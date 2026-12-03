import ModulesRegistry, { ScalarModule, SwitchModule } from "../../SyncModules/index.js";

/**
 * Live demo of the deck: peers holding real SyncModules registries, connected either through a
 * relay that keeps its own copy ( like SyncModules_Server ) or directly to each other ( peer to peer ).
 * Every message goes through a JSON round trip, a short delay, and is drawn on the topology.
 */

const HOP_DELAY = 380; /// ms per hop, so messages can be followed on screen
const SERVER = "server";
const SVG_NS = "http://www.w3.org/2000/svg";
const PEER_COLORS = { A: "#2a78d6", B: "#7048e8", C: "#2f9e44" };

/**
 * One client: a ModulesRegistry and a minimal GUI registry ( one widget per module ).
 */
class DemoPeer {
	#name;
	#registry;
	#element;
	#rows;
	#unsubscribes = [ ];

	/**
	 * @param {string} name
	 * @param {( from: string, payload: Object ) => void} sendFn
	 * @param {HTMLElement} container
	 */
	constructor ( name, sendFn, container ) {
		this.#name = name;
		this.#registry = new ModulesRegistry( ( payload ) => sendFn( name, payload ) );

		this.#element = document.createElement( "div" );
		this.#element.className = "peer";
		this.#element.innerHTML = `<h4><span style="color:${ PEER_COLORS[ name ] }">Peer ${ name }</span>
			<span><button data-add="ScalarModule">+ slider</button> <button data-add="SwitchModule">+ switch</button></span></h4>
			<div class="rows"><div class="empty">no module</div></div>`;
		this.#rows = this.#element.querySelector( ".rows" );
		this.#element.querySelectorAll( "[data-add]" ).forEach( button =>
			button.addEventListener( "click", ( ) => this.addModule( button.dataset.add ) )
		);
		container.append( this.#element );

		/// GUI registry: a widget for every module, created and removed with the modules
		this.#unsubscribes.push(
			this.#registry.setOnChange( this.#registry.commands.addModule, ( { UUID } ) => this.#addRow( UUID ) ),
			this.#registry.setOnChange( this.#registry.commands.removeModule, ( { UUID } ) => this.#removeRow( UUID ) ),
		);
	}

	/** @returns {string} */
	get name ( ) {
		return this.#name;
	}

	/** @returns {ModulesRegistry} */
	get registry ( ) {
		return this.#registry;
	}

	/**
	 * Creates a module, synced.
	 * @param {string} type
	 * @returns {import( "../../SyncModules/Core/ModuleCore.js" ).default}
	 */
	addModule ( type ) {
		const count = [ ...this.#registry.modules.values( ) ].filter( module => module.type == type ).length;
		const label = `${ type == ScalarModule.type ? "slider" : "switch" } ${ count + 1 }`;
		return this.#registry.addModule( type, crypto.randomUUID( ), true, label );
	}

	/**
	 * Applies a received payload, like ClientManager does.
	 * @param {Object} payload
	 */
	receive ( payload ) {
		this.#registry.getModule( payload.moduleUUID )?.input( payload );
		this.#element.classList.add( "flash" );
		setTimeout( ( ) => this.#element.classList.remove( "flash" ), 200 );
	}

	delete ( ) {
		this.#unsubscribes.forEach( unsubscribe => unsubscribe( ) );
		this.#element.remove( );
	}

	/** @param {string} UUID */
	#addRow ( UUID ) {
		const module = this.#registry.getModule( UUID );
		this.#rows.querySelector( ".empty" )?.remove( );

		const row = document.createElement( "div" );
		row.className = "row";
		row.dataset.uuid = UUID;
		row.innerHTML = `<span class="name"></span>`;
		const name = row.querySelector( ".name" );
		name.textContent = module.label;
		/// late joiners get the label with the module state, after the module is created
		module.setOnChange( module.commands.setLabel, ( { label } ) => name.textContent = label );

		if ( module.type == ScalarModule.type ) {
			const input = Object.assign( document.createElement( "input" ), { type: "range", min: 0, max: 1, step: 0.01 } );
			const readout = document.createElement( "span" );
			readout.className = "readout";
			const show = ( value ) => { input.value = value ?? 0; readout.textContent = Number( value ?? 0 ).toFixed( 2 ); };
			show( module.value );
			/// user change: method with sync = true
			input.addEventListener( "input", ( ) => module.updateValue( Number( input.value ), true ) );
			/// view: listens to every change, local or received
			module.setOnChange( module.commands.updateValue, ( { value } ) => show( value ) );
			row.append( input, readout );
		} else if ( module.type == SwitchModule.type ) {
			const input = Object.assign( document.createElement( "input" ), { type: "checkbox" } );
			input.checked = Boolean( module.value );
			input.addEventListener( "change", ( ) => module.toggle( input.checked, true ) );
			module.setOnChange( module.commands.toggle, ( { value } ) => input.checked = value );
			row.append( input );
		}

		const remove = document.createElement( "button" );
		remove.textContent = "×";
		remove.style.marginLeft = "auto";
		remove.addEventListener( "click", ( ) => this.#registry.removeModule( UUID, true ) );
		row.append( remove );

		this.#rows.append( row );
	}

	/** @param {string} UUID */
	#removeRow ( UUID ) {
		this.#rows.querySelector( `[data-uuid="${ UUID }"]` )?.remove( );
		if ( this.#rows.children.length == 0 ) {
			this.#rows.innerHTML = `<div class="empty">no module</div>`;
		}
	}
}

/**
 * The network: peers, an optional relay with its own copy, the topology drawing and the message log.
 */
class SyncDemo {
	#mode = "server"; /// "server" | "p2p"
	#peers = new Map( ); /// name -> DemoPeer
	#serverRegistry;
	#svg;
	#log;
	#peersElement;
	#positions = { };
	#generation = 0; /// messages of a previous reset are dropped

	/**
	 * @param {HTMLElement} root
	 */
	constructor ( root ) {
		this.#svg = root.querySelector( "svg.demo-topology" );
		this.#log = root.querySelector( ".demo-log" );
		this.#peersElement = root.querySelector( ".peers" );

		root.querySelectorAll( "[data-mode]" ).forEach( button =>
			button.addEventListener( "click", ( ) => this.reset( button.dataset.mode ) )
		);
		root.querySelector( "[data-join]" ).addEventListener( "click", ( ) => this.join( "C" ) );
		root.querySelector( "[data-reset]" ).addEventListener( "click", ( ) => this.reset( this.#mode ) );

		this.reset( "server" );
	}

	/**
	 * Starts over with peers A and B, A creating two modules.
	 * @param {"server"|"p2p"} mode
	 */
	reset ( mode ) {
		this.#mode = mode;
		this.#generation++;
		this.#peers.forEach( peer => peer.delete( ) );
		this.#peers.clear( );
		this.#log.innerHTML = "";

		document.querySelectorAll( "[data-mode]" ).forEach( button =>
			button.classList.toggle( "on", button.dataset.mode == mode )
		);

		/// the relay applies every payload to its copy; it only outputs in answer to a command
		this.#serverRegistry = mode == "server"
			? new ModulesRegistry( ( payload ) => this.#broadcast( SERVER, payload, [ ...this.#peers.keys( ) ] ) )
			: undefined;

		this.#addPeer( "A" );
		this.#addPeer( "B" );
		this.#draw( );

		const peerA = this.#peers.get( "A" );
		peerA.addModule( ScalarModule.type ).updateValue( 0.3, true );
		peerA.addModule( SwitchModule.type );
	}

	/**
	 * A late joiner gets the current state: from the relay copy, or from a peer already there.
	 * @param {string} name
	 */
	join ( name ) {
		if ( this.#peers.has( name ) ) {
			return;
		}

		this.#addPeer( name );
		this.#draw( );

		if ( this.#mode == "server" ) {
			this.#sendState( SERVER, this.#serverRegistry, name );
		} else {
			const [ first ] = this.#peers.keys( );
			this.#sendState( first, this.#peers.get( first ).registry, name );
		}
	}

	/** @param {string} name */
	#addPeer ( name ) {
		const peer = new DemoPeer( name, ( from, payload ) => this.#send( from, payload ), this.#peersElement );
		this.#peers.set( name, peer );
	}

	/**
	 * Registry state ( module list ) first, then the state of each module.
	 * @param {string} from
	 * @param {ModulesRegistry} registry
	 * @param {string} to
	 */
	#sendState ( from, registry, to ) {
		this.#hop( from, to, registry.outputState( ) );
		for ( const module of registry.modules.values( ) ) {
			if ( module !== registry ) {
				this.#hop( from, to, module.outputState( ) );
			}
		}
	}

	/**
	 * Payload output by a peer registry.
	 * @param {string} from
	 * @param {Object} payload
	 */
	#send ( from, payload ) {
		if ( this.#mode == "server" ) {
			this.#hop( from, SERVER, payload, ( received ) => {
				this.#serverRegistry.getModule( received.moduleUUID )?.input( received );
				const others = [ ...this.#peers.keys( ) ].filter( name => name != from );
				this.#broadcast( SERVER, received, others );
			} );
		} else {
			const others = [ ...this.#peers.keys( ) ].filter( name => name != from );
			this.#broadcast( from, payload, others );
		}
	}

	/**
	 * @param {string} from
	 * @param {Object} payload
	 * @param {string[]} targets - peer names
	 */
	#broadcast ( from, payload, targets ) {
		for ( const to of targets ) {
			this.#hop( from, to, payload );
		}
	}

	/**
	 * One message on one link: logged, drawn, delivered after HOP_DELAY as a JSON copy.
	 * @param {string} from
	 * @param {string} to
	 * @param {Object} payload
	 * @param {( payload: Object ) => void} [deliver] - peers receive by default
	 */
	#hop ( from, to, payload, deliver ) {
		const message = JSON.stringify( payload );
		const generation = this.#generation;

		this.#logMessage( from, to, payload );
		this.#animate( from, to );

		setTimeout( ( ) => {
			if ( generation != this.#generation ) {
				return;
			}
			const received = JSON.parse( message );
			( deliver ?? ( ( p ) => this.#peers.get( to )?.receive( p ) ) )( received );
		}, HOP_DELAY );
	}

	/**
	 * @param {string} from
	 * @param {string} to
	 * @param {Object} payload
	 */
	#logMessage ( from, to, payload ) {
		const { command, data } = payload;
		const color = ( name ) => PEER_COLORS[ name ] ?? "var(--net)";
		let detail = JSON.stringify( data );
		if ( command == "SET_STATE" && data.modulesData ) {
			detail = `{ modulesData: ${ data.modulesData.length } modules }`;
		}

		const line = document.createElement( "div" );
		line.innerHTML = `<span class="from" style="color:${ color( from ) }">${ from }</span> → `
			+ `<span class="from" style="color:${ color( to ) }">${ to }</span>  <b>${ command }</b> `
			+ `<span class="muted">${ detail.replace( /</g, "&lt;" ) }</span>`;
		this.#log.append( line );
		while ( this.#log.children.length > 9 ) {
			this.#log.firstElementChild.remove( );
		}
	}

	/**
	 * Topology: relay in the middle ( server mode ), or every peer linked to every other one.
	 */
	#draw ( ) {
		const names = [ ...this.#peers.keys( ) ];
		const width = 640, height = 300;
		const slots = {
			A: [ 110, 230 ], B: [ 530, 230 ], C: [ 320, 60 ],
		};
		const positions = { };
		names.forEach( name => positions[ name ] = slots[ name ] );

		let svg = "";
		if ( this.#mode == "server" ) {
			positions[ SERVER ] = [ 320, 175 ];
			if ( names.includes( "C" ) ) {
				positions[ SERVER ] = [ 320, 165 ];
			}
			for ( const name of names ) {
				svg += this.#line( positions[ SERVER ], positions[ name ] );
			}
		} else {
			for ( let i = 0; i < names.length; ++i ) {
				for ( let j = i + 1; j < names.length; ++j ) {
					svg += this.#line( positions[ names[ i ] ], positions[ names[ j ] ] );
				}
			}
		}

		if ( positions[ SERVER ] ) {
			const [ x, y ] = positions[ SERVER ];
			svg += `<rect x="${ x - 78 }" y="${ y - 30 }" width="156" height="60" rx="10" fill="#fdeee6" stroke="#eb6834" stroke-width="2"/>
				<text x="${ x }" y="${ y - 5 }" text-anchor="middle" font-size="18" font-weight="600" fill="#eb6834">server</text>
				<text x="${ x }" y="${ y + 17 }" text-anchor="middle" font-size="13" fill="#5f5e5a">copy of the modules</text>`;
		}
		for ( const name of names ) {
			const [ x, y ] = positions[ name ];
			svg += `<circle cx="${ x }" cy="${ y }" r="34" fill="#fff" stroke="${ PEER_COLORS[ name ] }" stroke-width="3"/>
				<text x="${ x }" y="${ y + 7 }" text-anchor="middle" font-size="22" font-weight="650" fill="${ PEER_COLORS[ name ] }">${ name }</text>`;
		}

		this.#svg.setAttribute( "viewBox", `0 0 ${ width } ${ height }` );
		this.#svg.innerHTML = svg;
		this.#positions = positions;
	}

	/**
	 * @param {number[]} a
	 * @param {number[]} b
	 * @returns {string}
	 */
	#line ( [ x1, y1 ], [ x2, y2 ] ) {
		return `<line x1="${ x1 }" y1="${ y1 }" x2="${ x2 }" y2="${ y2 }" stroke="#e3e1dc" stroke-width="3"/>`;
	}

	/**
	 * A dot travelling along the link during HOP_DELAY.
	 * @param {string} from
	 * @param {string} to
	 */
	#animate ( from, to ) {
		const a = this.#positions[ from ], b = this.#positions[ to ];
		if ( !a || !b ) {
			return;
		}

		const dot = document.createElementNS( SVG_NS, "circle" );
		dot.setAttribute( "r", 7 );
		dot.setAttribute( "fill", PEER_COLORS[ from ] ?? "#eb6834" );
		this.#svg.append( dot );

		const start = performance.now( );
		const step = ( now ) => {
			const t = Math.min( 1, ( now - start ) / HOP_DELAY );
			dot.setAttribute( "cx", a[ 0 ] + ( b[ 0 ] - a[ 0 ] ) * t );
			dot.setAttribute( "cy", a[ 1 ] + ( b[ 1 ] - a[ 1 ] ) * t );
			if ( t < 1 ) {
				requestAnimationFrame( step );
			} else {
				dot.remove( );
			}
		};
		requestAnimationFrame( step );
	}
}

/**
 * Starts the demo in every element marked data-sync-demo.
 */
export function initSyncDemos ( ) {
	document.querySelectorAll( "[data-sync-demo]" ).forEach( root => new SyncDemo( root ) );
}
