/**
 * Animated sequence diagrams: each phase ( a reveal fragment marked data-phase ) plays its
 * steps in order when shown. A step holding a line is drawn from start to end with a dot
 * travelling on it; other steps fade in. data-with-next plays a step together with the next one.
 */

const SPEED = 0.9; /// px per ms
const MIN_DURATION = 300; /// ms
const FADE = 250; /// ms
const SVG_NS = "http://www.w3.org/2000/svg";

const wait = ( ms ) => new Promise( resolve => setTimeout( resolve, ms ) );

/**
 * One phase: its steps, played in order.
 */
class Phase {
	#element;
	#run = 0; /// a new play or a reset stops the previous play
	#playing = Promise.resolve( );

	/** @param {SVGGElement} element */
	constructor ( element ) {
		this.#element = element;
	}

	/** @returns {SVGGElement[]} */
	get steps ( ) {
		return [ ...this.#element.querySelectorAll( ":scope > [data-step]" ) ];
	}

	/** @returns {Promise<void>} the current or last play */
	get playing ( ) {
		return this.#playing;
	}

	/**
	 * Hides the steps, then shows them one after the other.
	 * @returns {Promise<void>} resolved when the last step is shown, or the play is stopped
	 */
	play ( ) {
		this.#playing = this.#playSteps( );
		return this.#playing;
	}

	async #playSteps ( ) {
		const run = ++this.#run;
		const steps = this.steps;
		steps.forEach( step => Phase.#hide( step ) );

		for ( let i = 0; i < steps.length; ++i ) {
			const group = [ steps[ i ] ];
			while ( steps[ i ].hasAttribute( "data-with-next" ) && i + 1 < steps.length ) {
				group.push( steps[ ++i ] );
			}
			await Promise.all( group.map( step => Phase.#show( step, ( ) => run == this.#run ) ) );
			if ( run != this.#run ) {
				return;
			}
		}
	}

	/** Stops a running play and shows every step. */
	reset ( ) {
		++this.#run;
		this.steps.forEach( step => Phase.#showAt( step ) );
	}

	/** @param {SVGGElement} step */
	static #hide ( step ) {
		step.style.opacity = 0;
		const line = step.querySelector( "line" );
		if ( line && step.dataset.color ) {
			line.dataset.marker ??= line.getAttribute( "marker-end" ) ?? "";
			line.removeAttribute( "marker-end" );
			const length = Phase.#length( line );
			line.style.strokeDasharray = length;
			line.style.strokeDashoffset = length;
		}
	}

	/**
	 * @param {SVGGElement} step
	 * @param {( ) => boolean} alive - false once the play is stopped
	 */
	static async #show ( step, alive ) {
		const line = step.querySelector( "line" );
		step.style.opacity = 1;
		if ( !line || !step.dataset.color ) {
			await wait( FADE );
			return;
		}

		const length = Phase.#length( line );
		const duration = Math.max( MIN_DURATION, length / SPEED );
		const [ x1, y1, x2, y2 ] = [ "x1", "y1", "x2", "y2" ].map( name => Number( line.getAttribute( name ) ) );
		const dot = document.createElementNS( SVG_NS, "circle" );
		dot.setAttribute( "r", 7 );
		dot.setAttribute( "fill", step.dataset.color );
		step.append( dot );

		await new Promise( ( resolve ) => {
			const start = performance.now( );
			const frame = ( now ) => {
				const t = alive( ) ? Math.min( 1, ( now - start ) / duration ) : 1;
				line.style.strokeDashoffset = length * ( 1 - t );
				dot.setAttribute( "cx", x1 + ( x2 - x1 ) * t );
				dot.setAttribute( "cy", y1 + ( y2 - y1 ) * t );
				if ( t < 1 ) {
					requestAnimationFrame( frame );
				} else {
					resolve( );
				}
			};
			requestAnimationFrame( frame );
		} );

		dot.remove( );
		Phase.#showAt( step );
	}

	/** Final look of a step. @param {SVGGElement} step */
	static #showAt ( step ) {
		step.style.opacity = 1;
		const line = step.querySelector( "line" );
		if ( line && line.dataset.marker !== undefined ) {
			if ( line.dataset.marker ) {
				line.setAttribute( "marker-end", line.dataset.marker );
			}
			line.style.strokeDasharray = "";
			line.style.strokeDashoffset = "";
		}
	}

	/** @param {SVGLineElement} line */
	static #length ( line ) {
		const [ x1, y1, x2, y2 ] = [ "x1", "y1", "x2", "y2" ].map( name => Number( line.getAttribute( name ) ) );
		return Math.hypot( x2 - x1, y2 - y1 );
	}
}

/**
 * Plays the phases of every slide marked data-sequence when reveal shows them.
 * @param {import( "reveal.js" ).Api} deck
 */
export function initSequences ( deck ) {
	const phases = new Map( ); /// element -> Phase
	document.querySelectorAll( "[data-sequence] [data-phase]" ).forEach( element =>
		phases.set( element, new Phase( element ) )
	);

	deck.on( "fragmentshown", ( { fragments } ) =>
		fragments.forEach( fragment => phases.get( fragment )?.play( ) )
	);
	deck.on( "fragmenthidden", ( { fragments } ) =>
		fragments.forEach( fragment => phases.get( fragment )?.reset( ) )
	);

	/// ▶ play all: from the first phase, each phase once the previous one is done
	document.querySelectorAll( "[data-sequence] [data-play]" ).forEach( button =>
		button.addEventListener( "click", async ( ) => {
			const slide = button.closest( "[data-sequence]" );
			const count = slide.querySelectorAll( "[data-phase]" ).length;
			deck.navigateFragment( -1 );
			for ( let index = 0; index < count; ++index ) {
				if ( deck.getCurrentSlide( ) !== slide ) {
					return;
				}
				deck.navigateFragment( index );
				const element = slide.querySelectorAll( "[data-phase]" )[ index ];
				await phases.get( element ).playing;
				await wait( 500 );
			}
		} )
	);
}
