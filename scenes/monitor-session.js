import { AvatarModule, CameraModule, ObjectModule, OPrimitiveModule } from "../SyncModules_Monitor/SyncModules/index.js";
import { Euler, Matrix4, Quaternion, Vector3 } from "../SyncModules_Monitor/three/three.module.js";

/**
 * False session for the monitor demos: the modules of an instance with one user, animated without
 * network. An avatar walks around a few primitives, its head moves a CameraModule ( like the camera
 * of a real client ), and other CameraModules orbit around the scene.
 */

const UP = new Vector3( 0, 1, 0 );
const CENTER = new Vector3( 0, 0.7, 0 );
const HEAD_HEIGHT = 1.6; /// m
const WALK_RADIUS = 2.1; /// m
const WALK_SPEED = 0.35; /// rad per s
const AVATAR_COLOR = [ 0.16, 0.47, 0.84, 1 ];
const DARK_COLOR = [ 0.1, 0.1, 0.12, 1 ];

/// radius and height in m, speed in rad per s, phase in rad
const ORBITS = [
	{ radius: 3.0, height: 1.6, speed: 0.4, phase: 0.6 },
	{ radius: 3.2, height: 2.3, speed: -0.3, phase: 2.4 },
	{ radius: 2.9, height: 0.9, speed: 0.25, phase: 4.0 },
	{ radius: 2.4, height: 2.8, speed: -0.5, phase: 5.4 },
];

export default class MonitorSession {
	#registry;
	#avatar;
	#headCamera;
	#cameras = [ ]; /// { module, orbit }
	#primitives = { };

	#matrix = new Matrix4( );
	#quaternion = new Quaternion( );
	#position = new Vector3( );
	#target = new Vector3( );

	/**
	 * @param {import( "../SyncModules_Monitor/SyncModules/Core/ModulesRegistry.js" ).default} registry
	 * @param {number} [camerasCount] - orbiting cameras, the head camera is added to them
	 */
	constructor ( registry, camerasCount = ORBITS.length ) {
		this.#registry = registry;

		this.#addPrimitives( );
		this.#addAvatar( );

		this.#headCamera = this.#addCamera( "user ( head )" );
		ORBITS.slice( 0, camerasCount ).forEach( ( orbit, i ) =>
			this.#cameras.push( { module: this.#addCamera( `camera ${ i + 1 }` ), orbit } )
		);

		this.update( 0 );
	}

	/** @returns {CameraModule} camera moved by the avatar head */
	get headCamera ( ) {
		return this.#headCamera;
	}

	/**
	 * Moves every animated module.
	 * @param {number} time - s
	 */
	update ( time ) {
		this.#updatePrimitives( time );
		this.#updateAvatar( time );
		this.#updateCameras( time );
	}

	/**
	 * @param {string} type
	 * @param {string} [label]
	 * @returns {import( "../SyncModules_Monitor/SyncModules/Core/ModuleCore.js" ).default}
	 */
	#add ( type, label ) {
		return this.#registry.addModule( type, crypto.randomUUID( ), true, label );
	}

	/**
	 * @param {string} label
	 * @returns {CameraModule}
	 */
	#addCamera ( label ) {
		const module = this.#add( CameraModule.type, label );
		module.updateCamera( { fov: 50, aspect: 4 / 3, near: 0.1, far: 0.6 }, true );
		return module;
	}

	/**
	 * @param {string} primitive - one of OPrimitiveModule.primitiveTypes
	 * @param {number[]} color - rgba, 0 to 1
	 * @param {Partial<import( "../SyncModules_Monitor/SyncModules/TransformModule.js" ).Transform>} transform
	 * @param {string} [label]
	 * @returns {OPrimitiveModule}
	 */
	#addPrimitive ( primitive, color, transform, label ) {
		const module = this.#add( OPrimitiveModule.type, label );
		module.setPrimitive( primitive, true );
		module.setColor( color, true );
		module.updateTransform( transform, true );
		return module;
	}

	#addPrimitives ( ) {
		const { Cube, Sphere, Cone, Cylinder } = OPrimitiveModule.primitiveTypes;
		this.#primitives = {
			cube: this.#addPrimitive( Cube, [ 0.92, 0.41, 0.2, 1 ], { scale: [ 0.5, 0.5, 0.5 ] }, "cube" ),
			sphere: this.#addPrimitive( Sphere, [ 0.18, 0.62, 0.27, 1 ], { scale: [ 0.5, 0.5, 0.5 ] }, "sphere" ),
			cone: this.#addPrimitive( Cone, [ 0.44, 0.28, 0.91, 1 ], { translation: [ -0.5, 0.4, 0.9 ], scale: [ 0.6, 0.8, 0.6 ] }, "cone" ),
			cylinder: this.#addPrimitive( Cylinder, [ 0.95, 0.75, 0.2, 1 ], { translation: [ -0.7, 0.25, -0.8 ], scale: [ 0.7, 0.5, 0.7 ] }, "cylinder" ),
		};
	}

	/**
	 * One ObjectModule per role, its shape in the primitives under it.
	 */
	#addAvatar ( ) {
		const { Cube, Sphere, Capsule } = OPrimitiveModule.primitiveTypes;
		const shapes = {
			head: [
				[ Sphere, AVATAR_COLOR, { scale: [ 0.24, 0.28, 0.24 ] } ],
				[ Cube, DARK_COLOR, { translation: [ 0, 0.02, -0.11 ], scale: [ 0.2, 0.09, 0.06 ] } ],
			],
			left: [ [ Sphere, AVATAR_COLOR, { scale: [ 0.09, 0.07, 0.14 ] } ] ],
			right: [ [ Sphere, AVATAR_COLOR, { scale: [ 0.09, 0.07, 0.14 ] } ] ],
			chest: [ [ Capsule, AVATAR_COLOR, { translation: [ 0, -0.5, 0 ], scale: [ 0.36, 0.38, 0.22 ] } ] ],
		};

		this.#avatar = this.#add( AvatarModule.type, "user" );
		const parts = { };
		for ( const [ role, primitives ] of Object.entries( shapes ) ) {
			const part = this.#add( ObjectModule.type, role );
			part.addChildren( primitives.map( shape => this.#addPrimitive( ...shape ).UUID ), true );
			parts[ role ] = part.UUID;
		}
		this.#avatar.setParts( parts, true );
	}

	/** @param {number} time - s */
	#updatePrimitives ( time ) {
		const { cube, sphere } = this.#primitives;
		this.#quaternion.setFromAxisAngle( UP, time * 0.8 );
		cube.updateTransform( { translation: [ 0, 0.9 + 0.15 * Math.sin( time * 1.5 ), 0 ], rotation: this.#quaternion.toArray( ) }, true );
		sphere.updateTransform( { translation: [ 0.9, 0.25 + 0.8 * Math.abs( Math.sin( time * 2.2 ) ), 0.1 ] }, true );
	}

	/**
	 * Walks in circle, the head looking around the primitives, the hands swinging in front.
	 * @param {number} time - s
	 */
	#updateAvatar ( time ) {
		const angle = time * WALK_SPEED;
		this.#position.set(
			WALK_RADIUS * Math.cos( angle ),
			HEAD_HEIGHT + 0.03 * Math.sin( time * 6 ),
			WALK_RADIUS * Math.sin( angle )
		);
		this.#target.set( 0.8 * Math.sin( time * 0.9 ), 0.8 + 0.3 * Math.sin( time * 0.6 ), 0.8 * Math.cos( time * 0.7 ) );

		const head = {
			translation: this.#position.toArray( ),
			rotation: this.#lookAt( this.#position, this.#target ),
		};
		const body = new Quaternion( ).fromArray( AvatarModule.chestPose( head ).rotation );

		this.#avatar.updatePose( {
			head,
			left: this.#handPose( -1, time, body ),
			right: this.#handPose( 1, time, body ),
		}, true );

		/// what a client does with its own camera: the head pose is the camera pose
		this.#headCamera.updateTransform( head, true );
	}

	/**
	 * @param {number} side - -1 left, 1 right
	 * @param {number} time - s
	 * @param {Quaternion} body - rotation of the chest
	 * @returns {import( "../SyncModules_Monitor/SyncModules/AvatarModule.js" ).Pose}
	 */
	#handPose ( side, time, body ) {
		const swing = Math.sin( time * 3 ) * side;
		const translation = new Vector3( 0.25 * side, -0.38 + 0.06 * swing, -0.45 + 0.1 * swing )
			.applyQuaternion( body ).add( this.#position ).toArray( );
		const rotation = new Quaternion( ).setFromEuler( new Euler( 0.4 + 0.3 * swing, 0, 0 ) ).premultiply( body ).toArray( );
		return { translation, rotation };
	}

	/** @param {number} time - s */
	#updateCameras ( time ) {
		for ( const { module, orbit } of this.#cameras ) {
			const angle = orbit.phase + time * orbit.speed;
			this.#position.set( orbit.radius * Math.cos( angle ), orbit.height, orbit.radius * Math.sin( angle ) );
			module.updateTransform( {
				translation: this.#position.toArray( ),
				rotation: this.#lookAt( this.#position, CENTER ),
			}, true );
		}
	}

	/**
	 * @param {Vector3} position
	 * @param {Vector3} target
	 * @returns {number[]} quaternion, -z toward the target
	 */
	#lookAt ( position, target ) {
		this.#matrix.lookAt( position, target, UP );
		return this.#quaternion.setFromRotationMatrix( this.#matrix ).toArray( );
	}
}
