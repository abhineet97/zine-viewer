import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const PAGE_W = 3;
const PAGE_H = 4;
const FLIP_DURATION = 800;
const NUM_LEAVES = 4;

export class Book {
  constructor(canvas) {
    this.canvas = canvas;
    this.leaves = [];
    this.currentLeaf = 0; // next leaf to flip (0 = cover showing)
    this.animating = false;

    this._initScene();
    this._animate = this._animate.bind(this);
    this._animate();
  }

  _initScene() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setClearColor(0x0d0d0d);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    this.camera.position.set(0, 6, 6);
    this.camera.lookAt(0, 0, 0);

    const ambient = new THREE.AmbientLight(0xffffff, 0.6);
    const dir = new THREE.DirectionalLight(0xffffff, 0.8);
    dir.position.set(2, 8, 4);
    this.scene.add(ambient, dir);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.1;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 20;
    this.controls.target.set(0, 0, 0);

    // Raycasting for click/tap to flip
    this._raycaster = new THREE.Raycaster();
    this._pointer = new THREE.Vector2();
    this._pointerDown = null;
    this.onFlip = null; // callback after a flip

    this.canvas.addEventListener('pointerdown', (e) => {
      this._pointerDown = { x: e.clientX, y: e.clientY };
    });
    this.canvas.addEventListener('pointerup', (e) => {
      if (!this._pointerDown) return;
      const dx = e.clientX - this._pointerDown.x;
      const dy = e.clientY - this._pointerDown.y;
      // Only count as a click if pointer barely moved (not an orbit drag)
      if (dx * dx + dy * dy < 25) {
        this._handleClick(e);
      }
      this._pointerDown = null;
    });

    this._handleResize();
    this._resizeObserver = new ResizeObserver(() => this._handleResize());
    this._resizeObserver.observe(this.canvas.parentElement);
  }

  _handleResize() {
    const parent = this.canvas.parentElement;
    const w = parent.clientWidth;
    const h = parent.clientHeight - 60; // leave room for controls
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  loadImages(images) {
    // images: array of 8 HTMLImageElement
    // Leaf i: front = images[i*2], back = images[i*2+1]
    this.leaves.forEach(l => this.scene.remove(l.group));
    this.leaves = [];
    this.currentLeaf = 0;

    for (let i = 0; i < NUM_LEAVES; i++) {
      const leaf = this._createLeaf(images[i * 2], images[i * 2 + 1], i);
      this.leaves.push(leaf);
      this.scene.add(leaf.group);
    }
  }

  _createLeaf(frontImg, backImg, index) {
    const geom = new THREE.PlaneGeometry(PAGE_W, PAGE_H);
    // Shift geometry so left edge is at x=0 (pivot at spine)
    geom.translate(PAGE_W / 2, 0, 0);

    // Front face
    const frontTex = new THREE.Texture(frontImg);
    frontTex.needsUpdate = true;
    frontTex.colorSpace = THREE.SRGBColorSpace;
    const frontMat = new THREE.MeshStandardMaterial({
      map: frontTex,
      side: THREE.FrontSide,
      roughness: 0.8,
      metalness: 0.0,
    });
    const frontMesh = new THREE.Mesh(geom, frontMat);

    // Back face — uses a cloned geometry flipped
    const backGeom = new THREE.PlaneGeometry(PAGE_W, PAGE_H);
    backGeom.translate(PAGE_W / 2, 0, 0);
    // Flip UVs horizontally for back side
    const uvAttr = backGeom.attributes.uv;
    for (let j = 0; j < uvAttr.count; j++) {
      uvAttr.setX(j, 1 - uvAttr.getX(j));
    }

    const backTex = new THREE.Texture(backImg);
    backTex.needsUpdate = true;
    backTex.colorSpace = THREE.SRGBColorSpace;
    const backMat = new THREE.MeshStandardMaterial({
      map: backTex,
      side: THREE.BackSide,
      roughness: 0.8,
      metalness: 0.0,
    });
    const backMesh = new THREE.Mesh(backGeom, backMat);

    const group = new THREE.Group();
    group.add(frontMesh, backMesh);

    // Stack pages with slight z-offset so they don't z-fight
    const z = (NUM_LEAVES - index) * 0.005;
    group.position.set(0, 0, z);
    group.rotation.y = 0; // starts on the right (un-flipped)

    return { group, frontMesh, backMesh, flipped: false };
  }

  _handleClick(e) {
    if (this.animating) return;
    const rect = this.canvas.getBoundingClientRect();
    this._pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this._pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this._raycaster.setFromCamera(this._pointer, this.camera);

    const meshes = this.leaves.flatMap(l => [l.frontMesh, l.backMesh]);
    const hits = this._raycaster.intersectObjects(meshes);
    if (hits.length === 0) return;

    // Determine which side was clicked based on the world-space x of the hit
    const hitX = hits[0].point.x;
    let flipped = false;
    if (hitX >= 0) {
      flipped = this.flipForward();
    } else {
      flipped = this.flipBackward();
    }
    if (flipped && this.onFlip) this.onFlip();
  }

  flipForward() {
    if (this.animating || this.currentLeaf >= NUM_LEAVES) return false;
    const leaf = this.leaves[this.currentLeaf];
    this._animateFlip(leaf, 0, -Math.PI, () => {
      leaf.flipped = true;
      // Move z so flipped pages stack correctly on the left
      leaf.group.position.z = this.currentLeaf * 0.005;
      this.currentLeaf++;
    });
    return true;
  }

  flipBackward() {
    if (this.animating || this.currentLeaf <= 0) return false;
    this.currentLeaf--;
    const leaf = this.leaves[this.currentLeaf];
    this._animateFlip(leaf, -Math.PI, 0, () => {
      leaf.flipped = false;
      leaf.group.position.z = (NUM_LEAVES - this.currentLeaf) * 0.005;
    });
    return true;
  }

  _animateFlip(leaf, fromAngle, toAngle, onDone) {
    this.animating = true;
    const start = performance.now();

    const tick = () => {
      const elapsed = performance.now() - start;
      let t = Math.min(elapsed / FLIP_DURATION, 1);
      // Ease in-out cubic
      t = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      leaf.group.rotation.y = fromAngle + (toAngle - fromAngle) * t;

      if (elapsed < FLIP_DURATION) {
        requestAnimationFrame(tick);
      } else {
        leaf.group.rotation.y = toAngle;
        this.animating = false;
        onDone();
      }
    };
    requestAnimationFrame(tick);
  }

  get pageState() {
    // Returns a description like "Cover" or "Pages 2-3"
    const c = this.currentLeaf;
    if (c === 0) return 'Front Cover';
    if (c === NUM_LEAVES) return 'Back Cover';
    const left = c * 2;
    const right = c * 2 + 1;
    return `Pages ${left} – ${right}`;
  }

  get canFlipForward() {
    return this.currentLeaf < NUM_LEAVES;
  }

  get canFlipBackward() {
    return this.currentLeaf > 0;
  }

  _animate() {
    requestAnimationFrame(this._animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this._resizeObserver?.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.leaves.forEach(l => {
      l.frontMesh.geometry.dispose();
      l.frontMesh.material.map.dispose();
      l.frontMesh.material.dispose();
      l.backMesh.geometry.dispose();
      l.backMesh.material.map.dispose();
      l.backMesh.material.dispose();
      this.scene.remove(l.group);
    });
    this.leaves = [];
  }
}
