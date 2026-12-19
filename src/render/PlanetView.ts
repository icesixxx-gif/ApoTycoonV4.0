import * as THREE from "three";
export class PlanetView {
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  private planet!: THREE.Mesh;
  private frame = 0;
  private dragging = false;
  private previousX = 0;
  constructor(private host: HTMLElement, private onSelect: () => void) {}
  async init(): Promise<void> {
    this.renderer = new THREE.WebGLRenderer({antialias:true,alpha:false});
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,2));
    this.renderer.setSize(this.host.clientWidth,this.host.clientHeight);
    this.host.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color("#10191a");
    this.camera.position.set(0,0,3.2);
    this.scene.add(new THREE.AmbientLight(0xffffff,1.8));
    const light = new THREE.DirectionalLight(0xffe6c1,2.2); light.position.set(3,2,4); this.scene.add(light);
    this.planet = new THREE.Mesh(new THREE.SphereGeometry(1,48,32),new THREE.MeshStandardMaterial({color:0x536d61,roughness:1}));
    this.scene.add(this.planet);
    const marker = new THREE.Mesh(new THREE.SphereGeometry(.055,16,12),new THREE.MeshBasicMaterial({color:0xe9bd68}));
    marker.position.set(.56,.28,.78); this.planet.add(marker);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.13,.008,8,96),new THREE.MeshBasicMaterial({color:0x8cae9c,transparent:true,opacity:.35}));
    this.scene.add(ring);
    this.host.addEventListener("pointerdown",this.down);
    window.addEventListener("pointerup",this.up);
    this.host.addEventListener("pointermove",this.move);
    this.host.addEventListener("dblclick",this.select);
    this.host.addEventListener("wheel",this.wheel,{passive:false});
    this.animate();
  }
  private down=(e:PointerEvent)=>{this.dragging=true;this.previousX=e.clientX;};
  private up=()=>{this.dragging=false;};
  private move=(e:PointerEvent)=>{if(this.dragging){this.planet.rotation.y+=(e.clientX-this.previousX)*.008;this.previousX=e.clientX;}};
  private select=()=>this.onSelect();
  private wheel=(e:WheelEvent)=>{e.preventDefault();this.camera.position.z=Math.max(2,Math.min(5,this.camera.position.z+e.deltaY*.003));};
  private animate=()=>{this.frame=requestAnimationFrame(this.animate);this.planet.rotation.y+=.0008;this.renderer.render(this.scene,this.camera);};
  destroy():void {
    cancelAnimationFrame(this.frame); this.host.removeEventListener("pointerdown",this.down);
    this.host.removeEventListener("pointermove",this.move); this.host.removeEventListener("dblclick",this.select);
    this.host.removeEventListener("wheel",this.wheel); window.removeEventListener("pointerup",this.up);
    this.renderer.dispose();
  }
}
