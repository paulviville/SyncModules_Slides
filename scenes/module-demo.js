import { ScalarModule } from "../SyncModules/index.js";

/**
 * Interactive "synchronizable module" diagram: one real ScalarModule. Received commands go through
 * onCommand to the data; controls write the data with sync = true; onChange notifies the GUI and,
 * when synced, emits the command.
 * Every call is drawn as a dot travelling along the matching arrow of the diagram.
 */

const SPEED = 0.45; /// px per ms along the paths
const MIN_DURATION = 260; /// ms
const COLORS = { net: "#eb6834", gui: "#2f9e44", ctrl: "#e03131" };
const SVG_NS = "http://www.w3.org/2000/svg";
const LOG_LINES = 6;

class ModuleDemo {
	#root;
	#svg;
	#module;
	#log;
	#control;
	#controller;
	#controllerTimer;

	/**
	 * @param {HTMLElement} root - element holding the svg.module-demo, the controls and the log
	 */
	constructor ( root ) {
		this.#root = root;
		this.#svg = root.querySelector( "svg.module-demo" );
		this.#log = root.querySelector( ".module-log" );
		this.#control = root.querySelector( "[data-control]" );
		this.#controller = root.querySelector( "[data-controller]" );

		this.#module = new ScalarModule( crypto.randomUUID( ), "value" );
		this.#module.updateValue( Number( this.#control.value ) );
		this.#showState( this.#module.value );
		this.#showGUI( this.#module.value );

		/// view / GUI side: listens to every change, local or received
		this.#module.setOnChange( this.#module.commands.updateValue, ( { value } ) => {
			this.#showState( value );
			this.#travel( [ "dataToChange", "toGui" ], COLORS.gui ).then( ( ) => this.#showGUI( value ) );
		} );

		/// network side: only what is called with sync = true goes out
		this.#module.setOutputFn( ( payload ) => {
			this.#travel( [ "dataToChange", "changeToOut", "out" ], COLORS.net ).then( ( ) =>
				this.#write( `<b class="net">output</b> ${ payload.command } ${ JSON.stringify( payload.data ) }` )
			);
		} );

		this.#control.addEventListener( "change", ( ) => this.#fromControls( Number( this.#control.value ) ) );
		root.querySelector( "[data-receive]" ).addEventListener( "click", ( ) => this.#receive( ) );
		this.#controller.addEventListener( "click", ( ) => this.#toggleController( ) );
	}

	/**
	 * A control ( slider, gizmo, physics… ) calls the method with sync = true.
	 * @param {number} value
	 */
	#fromControls ( value ) {
		this.#write( `<b class="ctrl">control</b> updateValue( ${ value.toFixed( 2 ) }, true )` );
		this.#travel( [ "fromControls" ], COLORS.ctrl ).then( ( ) => this.#module.updateValue( value, true ) );
	}

	/**
	 * A payload from another peer: input calls the same method with sync = false, nothing is sent back.
	 */
	#receive ( ) {
		const value = Math.round( Math.random( ) * 100 ) / 100;
		const payload = JSON.parse( JSON.stringify( {
			moduleUUID: this.#module.UUID,
			timestamp: Date.now( ),
			command: this.#module.commands.updateValue,
			data: { value },
		} ) );
		this.#write( `<b class="net">input</b> ${ payload.command } ${ JSON.stringify( payload.data ) }` );
		this.#travel( [ "in", "inToCommand", "commandToData" ], COLORS.net ).then( ( ) => {
			this.#module.input( payload );
			this.#write( `<span class="muted">sync = false: applied, GUI notified, nothing sent back</span>` );
		} );
	}

	/**
	 * A controller with its own logic ( here an oscillation ) driving the module, like physics or AI would.
	 */
	#toggleController ( ) {
		if ( this.#controllerTimer ) {
			this.#stopController( );
			return;
		}

		const start = performance.now( );
		this.#controller.classList.add( "on" );
		this.#controllerTimer = setInterval( ( ) => {
			if ( !this.#root.classList.contains( "present" ) ) {
				this.#stopController( );
				return;
			}
			const value = Math.round( ( 0.5 + 0.4 * Math.sin( ( performance.now( ) - start ) / 900 ) ) * 100 ) / 100;
			this.#control.value = value;
			this.#fromControls( value );
		}, 1100 );
	}

	#stopController ( ) {
		clearInterval( this.#controllerTimer );
		this.#controllerTimer = undefined;
		this.#controller.classList.remove( "on" );
	}

	/** @param {number} value */
	#showState ( value ) {
		this.#svg.querySelector( "[data-state-value]" ).textContent = `value = ${ Number( value ).toFixed( 2 ) }`;
	}

	/** @param {number} value */
	#showGUI ( value ) {
		const bar = this.#svg.querySelector( "[data-gui-bar]" );
		bar.setAttribute( "width", Number( bar.dataset.width ) * value );
		this.#svg.querySelector( "[data-gui-value]" ).textContent = Number( value ).toFixed( 2 );
	}

	/** @param {string} html */
	#write ( html ) {
		const line = document.createElement( "div" );
		line.innerHTML = html;
		this.#log.append( line );
		while ( this.#log.children.length > LOG_LINES ) {
			this.#log.firstElementChild.remove( );
		}
	}

	/**
	 * Moves a dot along the named paths, one after the other.
	 * @param {string[]} names - data-path values
	 * @param {string} color
	 * @returns {Promise<void>} resolved when the dot arrives
	 */
	async #travel ( names, color ) {
		for ( const name of names ) {
			await travelAlong( this.#svg, this.#svg.querySelector( `[data-path="${ name }"]` ), color );
		}
	}
}

/**
 * Moves a dot along one path of an svg.
 * @param {SVGSVGElement} svg
 * @param {SVGGeometryElement} path
 * @param {string} color
 * @param {number} [speed] - px per ms
 * @returns {Promise<void>}
 */
export function travelAlong ( svg, path, color, speed = SPEED ) {
	return new Promise( ( resolve ) => {
		const length = path.getTotalLength( );
		const duration = Math.max( MIN_DURATION, length / speed );
		const dot = document.createElementNS( SVG_NS, "circle" );
		dot.setAttribute( "r", 7 );
		dot.setAttribute( "fill", color );
		svg.append( dot );

		const start = performance.now( );
		const step = ( now ) => {
			const t = Math.min( 1, ( now - start ) / duration );
			const point = path.getPointAtLength( length * t );
			dot.setAttribute( "cx", point.x );
			dot.setAttribute( "cy", point.y );
			if ( t < 1 ) {
				requestAnimationFrame( step );
			} else {
				dot.remove( );
				resolve( );
			}
		};
		requestAnimationFrame( step );
	} );
}

/**
 * Starts the demo in every element marked data-module-demo.
 */
export function initModuleDemos ( ) {
	document.querySelectorAll( "[data-module-demo]" ).forEach( root => new ModuleDemo( root ) );
}
