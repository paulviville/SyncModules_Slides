import * as THREE from "../SyncModules_Monitor/three/three.module.js";
import { OrbitControls } from "../SyncModules_Monitor/three/controls/OrbitControls.js";
import ModulesRegistry from "../SyncModules_Monitor/SyncModules/index.js";
import ViewsRegistry, { ViewCore } from "../SyncModules_Monitor/SyncModulesViews/index.js";
import MonitorController, { MONITOR_MODES } from "../SyncModules_Monitor/MonitorController.js";
import ModulesLogger from "../SyncModules_Monitor/ModulesLogger.js";
import ModulesReplayer from "../SyncModules_Monitor/ModulesReplayer.js";
import MonitorSession from "./monitor-session.js";

/**
 * Monitor demos of the deck: the MonitorController, ModulesLogger and ModulesReplayer of
 * SyncModules_Monitor, on the modules of a false session ( MonitorSession ).
 * A demo only runs while its slide is shown.
 */

const MODE_DURATION = 7; /// s per view option
const MODES_ORDER = [ MONITOR_MODES.overview, MONITOR_MODES.grid, MONITOR_MODES.follow ];
const RECORD_DURATION = 5000; /// ms
const REPLAY_SPEED = 0.5;
const LOAD_DURATION = 1.5; /// s, the file goes from one monitor to the other
const HOLD_DURATION = 3; /// s, before recording again
const MAX_FRAME_TIME = 0.1; /// s

/// no axes on every module
ViewCore.debug = false;

const seconds = ( ms ) => ( ms / 1000 ).toFixed( 1 );

/**
 * One monitor in an element: registry, views, scene and MonitorController.
 * Stands for the SceneController of SyncModules_Monitor, without its editing controllers.
 */
class DemoMonitor {
	#container;
	#deck;
	#registry = new ModulesRegistry( );
	#controller;
	#renderer = new THREE.WebGLRenderer( { antialias: true } );
	#scene = new THREE.Scene( );
	#camera = new THREE.PerspectiveCamera( 50, 1, 0.1, 100 );
	#modeElement = document.createElement( "div" );
	#size = "";

	/** set by MonitorController */
	renderView;
	controls;

	/**
	 * @param {HTMLElement} container
	 * @param {import( "reveal.js" ).Api} deck
	 */
	constructor ( container, deck ) {
		this.#container = container;
		this.#deck = deck;

		this.#renderer.autoClear = false; /// MonitorController clears each tile
		container.append( this.#renderer.domElement );

		this.#camera.position.set( 3.6, 3.1, 4.1 );
		this.controls = new OrbitControls( this.#camera, this.#renderer.domElement );
		this.controls.target.set( 0, 0.9, 0 );
		this.controls.update( );

		const light = new THREE.DirectionalLight( 0xffffff, 2 );
		light.position.set( 2, 5, 3 );
		this.#scene.background = new THREE.Color( 0xdddcd8 );
		this.#scene.add( new THREE.AmbientLight( 0xffffff, 1.2 ), light, new THREE.GridHelper( 10, 10, 0x8a8984, 0xb5b3ad ) );

		const viewsRegistry = new ViewsRegistry( this.#registry );
		this.#scene.add( viewsRegistry );

		this.#controller = new MonitorController( {
			sceneController: this,
			modulesRegistry: this.#registry,
			viewsRegistry,
			container,
		} );

		this.#modeElement.className = "monitor-mode";
		container.append( this.#modeElement );
	}

	/** @returns {ModulesRegistry} */
	get registry ( ) {
		return this.#registry;
	}

	/** @returns {MonitorController} */
	get controller ( ) {
		return this.#controller;
	}

	render ( ) {
		this.#resize( );
		this.renderView( this.#renderer, this.#scene, this.#camera );

		const { mode } = this.#controller;
		if ( this.#modeElement.textContent != mode ) {
			this.#modeElement.textContent = mode;
		}
	}

	/** Removes every module. */
	clear ( ) {
		for ( const UUID of this.#registry.modulesList ) {
			this.#registry.removeModule( UUID );
		}
	}

	/**
	 * Layout size of the container, with the pixels of the slide once scaled by reveal.
	 */
	#resize ( ) {
		const { clientWidth: width, clientHeight: height } = this.#container;
		const pixelRatio = Math.min( 2, window.devicePixelRatio * this.#deck.getScale( ) );
		const size = `${ width } ${ height } ${ pixelRatio }`;
		if ( size == this.#size || width == 0 || height == 0 ) {
			return;
		}

		this.#size = size;
		this.#renderer.setPixelRatio( pixelRatio );
		this.#renderer.setSize( width, height );
		this.#camera.aspect = width / height;
		this.#camera.updateProjectionMatrix( );
	}
}

/**
 * Base of the demos: frames while the slide is shown.
 * Subclasses extend start, stop and update.
 */
class SlideDemo {
	#frame;
	#lastTime = 0;

	/** @returns {void} slide shown */
	start ( ) {
		this.#lastTime = performance.now( );
		this.#frame = requestAnimationFrame( ( time ) => this.#tick( time ) );
	}

	/** @returns {void} slide left */
	stop ( ) {
		cancelAnimationFrame( this.#frame );
	}

	/**
	 * @param {number} frameTime - s since the last frame
	 */
	update ( frameTime ) {
		return;
	}

	/** @param {DOMHighResTimeStamp} time */
	#tick ( time ) {
		const frameTime = Math.min( Math.max( time - this.#lastTime, 0 ) / 1000, MAX_FRAME_TIME );
		this.#lastTime = time;
		this.#frame = requestAnimationFrame( ( time ) => this.#tick( time ) );
		this.update( frameTime );
	}
}

/**
 * The view options of the monitor, one after the other: overview, grid, follow ( the user's head ).
 * A button stops on its option, "auto" cycles again.
 */
class ViewsDemo extends SlideDemo {
	#root;
	#monitor;
	#session;
	#time = 0; /// s, of the session
	#modeTime = 0; /// s, in the current option
	#auto = true;

	/**
	 * @param {HTMLElement} root
	 * @param {import( "reveal.js" ).Api} deck
	 */
	constructor ( root, deck ) {
		super( );

		this.#root = root;
		this.#monitor = new DemoMonitor( root.querySelector( ".monitor" ), deck );
		this.#session = new MonitorSession( this.#monitor.registry );

		root.querySelectorAll( "button[data-view-mode]" ).forEach( button =>
			button.addEventListener( "click", ( ) => {
				this.#auto = false;
				this.#setMode( button.dataset.viewMode );
			} )
		);
		root.querySelector( "[data-auto]" ).addEventListener( "click", ( ) => {
			this.#auto = true;
			this.#setMode( this.#monitor.controller.mode );
		} );
	}

	start ( ) {
		this.#auto = true;
		this.#setMode( MODES_ORDER[ 0 ] );
		super.start( );
	}

	/** @param {number} frameTime - s */
	update ( frameTime ) {
		this.#time += frameTime;
		this.#modeTime += frameTime;
		if ( this.#auto && this.#modeTime >= MODE_DURATION ) {
			const index = MODES_ORDER.indexOf( this.#monitor.controller.mode );
			this.#setMode( MODES_ORDER[ ( index + 1 ) % MODES_ORDER.length ] );
		}

		this.#session.update( this.#time );
		this.#monitor.render( );
	}

	/** @param {string} mode - one of MONITOR_MODES */
	#setMode ( mode ) {
		this.#modeTime = 0;
		if ( mode == MONITOR_MODES.follow ) {
			this.#monitor.controller.follow( this.#session.headCamera.UUID );
		} else {
			this.#monitor.controller.mode = mode;
		}

		this.#root.querySelectorAll( "[data-view-mode]" ).forEach( element =>
			element.classList.toggle( "on", element.dataset.viewMode == mode )
		);
		this.#root.querySelector( "[data-auto]" ).classList.toggle( "on", this.#auto );
	}
}

/**
 * Record and replay: the left monitor ( overview ) records the live session, the log goes through
 * json like a saved file, the right monitor ( grid ) replays it slower. Then again.
 */
class ReplayDemo extends SlideDemo {
	#live;
	#replay;
	#session;
	#logger;
	#replayer;
	#elements = { };
	#speeds = [ ]; /// buttons
	#phase = "record"; /// "record" | "load" | "replay" | "hold"
	#phaseTime = 0; /// s
	#time = 0; /// s, of the session

	/**
	 * @param {HTMLElement} root
	 * @param {import( "reveal.js" ).Api} deck
	 */
	constructor ( root, deck ) {
		super( );

		for ( const name of [ "live", "replay", "record-status", "record-bar", "file", "file-size", "replay-status", "replay-bar", "play", "again" ] ) {
			this.#elements[ name ] = root.querySelector( `[data-${ name }]` );
		}

		this.#live = new DemoMonitor( this.#elements.live, deck );
		this.#replay = new DemoMonitor( this.#elements.replay, deck );
		this.#replay.controller.mode = MONITOR_MODES.grid;

		this.#session = new MonitorSession( this.#live.registry, 3 );
		this.#logger = new ModulesLogger( this.#live.registry );
		this.#replayer = new ModulesReplayer( this.#replay.registry );

		this.#elements.again.addEventListener( "click", ( ) => this.#record( ) );
		this.#elements.play.addEventListener( "click", ( ) =>
			this.#replayer.playing ? this.#replayer.pause( ) : this.#replayer.play( )
		);
		this.#speeds = [ ...root.querySelectorAll( "[data-speed]" ) ];
		this.#speeds.forEach( button =>
			button.addEventListener( "click", ( ) => this.#setSpeed( Number( button.dataset.speed ) ) )
		);
	}

	start ( ) {
		this.#setSpeed( REPLAY_SPEED );
		this.#record( );
		super.start( );
	}

	stop ( ) {
		super.stop( );
		this.#logger.stop( );
		this.#replayer.pause( );
	}

	/** @param {number} frameTime - s */
	update ( frameTime ) {
		this.#time += frameTime;
		this.#phaseTime += frameTime;
		this.#session.update( this.#time );

		switch ( this.#phase ) {
			case "record":
				if ( this.#logger.time >= RECORD_DURATION ) {
					this.#load( );
				}
				break;
			case "load":
				if ( this.#phaseTime >= LOAD_DURATION ) {
					this.#setPhase( "replay" );
					this.#replayer.play( );
				}
				break;
			case "replay":
				if ( this.#replayer.ended ) {
					this.#setPhase( "hold" );
				}
				break;
			case "hold":
				if ( this.#replayer.playing ) {
					this.#setPhase( "replay" ); /// played again by the user
				} else if ( this.#phaseTime >= HOLD_DURATION ) {
					this.#record( );
				}
				break;
		}

		this.#live.render( );
		this.#replay.render( );
		this.#updateStatus( );
	}

	/** @param {number} speed */
	#setSpeed ( speed ) {
		this.#replayer.speed = speed;
		this.#speeds.forEach( button => button.classList.toggle( "on", Number( button.dataset.speed ) == speed ) );
	}

	/** @param {string} phase */
	#setPhase ( phase ) {
		this.#phase = phase;
		this.#phaseTime = 0;
	}

	/** Starts over: empty replay, new recording. */
	#record ( ) {
		this.#replayer.clear( );
		this.#replay.clear( );
		this.#logger.stop( );
		this.#logger.record( );
		this.#elements[ "file-size" ].textContent = "";
		this.#setPhase( "record" );
	}

	/** Same json as "save json" then "load json", without the file dialogs. */
	#load ( ) {
		this.#logger.stop( );
		const json = JSON.stringify( this.#logger.log );
		this.#elements[ "file-size" ].textContent = `${ ( json.length / 1e6 ).toFixed( 1 ) } MB`;
		this.#replayer.load( JSON.parse( json ) );
		this.#setPhase( "load" );
	}

	#updateStatus ( ) {
		const logger = this.#logger;
		const replayer = this.#replayer;
		const elements = this.#elements;

		elements[ "record-status" ].textContent = logger.recording
			? `● recording ${ seconds( logger.time ) } / ${ seconds( RECORD_DURATION ) } s, ${ logger.eventsCount } events`
			: `■ stopped, ${ logger.eventsCount } events`;
		elements[ "record-status" ].classList.toggle( "recording", logger.recording );
		elements[ "record-bar" ].style.width = `${ Math.min( 1, logger.time / RECORD_DURATION ) * 100 }%`;

		elements.file.classList.toggle( "on", replayer.hasLog );

		const state = this.#phase == "load" ? "log loaded," : replayer.playing ? "▶ replay" : replayer.ended ? "■ end" : "❚❚ paused";
		elements[ "replay-status" ].textContent = replayer.hasLog
			? `${ state } ${ seconds( replayer.clock ) } / ${ seconds( replayer.duration ) } s at ${ replayer.speed }×`
			: "waiting for a log";
		elements[ "replay-bar" ].style.width = `${ replayer.hasLog ? replayer.clock / replayer.duration * 100 : 0 }%`;

		elements.play.disabled = this.#phase == "record" || this.#phase == "load";
		const label = replayer.playing ? "❚❚ pause" : "▶ play";
		if ( elements.play.textContent != label ) {
			elements.play.textContent = label;
		}
	}
}

/**
 * Runs the demo of each slide marked data-monitor-views or data-monitor-replay while it is shown.
 * A demo is created the first time its slide is shown ( WebGL contexts, size of the elements ).
 * @param {import( "reveal.js" ).Api} deck
 */
export function initMonitorDemos ( deck ) {
	const demos = new Map( ); /// slide -> SlideDemo
	let current;

	const show = ( slide ) => {
		current?.stop( );
		current = undefined;

		const Demo = slide?.hasAttribute( "data-monitor-views" ) ? ViewsDemo
			: slide?.hasAttribute( "data-monitor-replay" ) ? ReplayDemo
			: undefined;
		if ( Demo === undefined ) {
			return;
		}

		if ( !demos.has( slide ) ) {
			demos.set( slide, new Demo( slide, deck ) );
		}
		current = demos.get( slide );
		current.start( );
	};

	deck.on( "slidechanged", ( { currentSlide } ) => show( currentSlide ) );
	show( deck.getCurrentSlide( ) );
}
