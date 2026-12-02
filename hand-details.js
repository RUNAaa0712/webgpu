import * as T from 'three';

// Front coordinates place each digit in the palm. Its profile coordinate
// sets the depth of each knuckle and fingertip independently.
function point([x,y,profile]) {
  return new T.Vector3((x-263)/128,(873-y)/128,(680-profile)/128);
}
const skin = new T.MeshStandardMaterial({color:0xf0cdb3, roughness:.9});
const nail = new T.MeshStandardMaterial({color:0x357f80, roughness:.65});
const tip = new T.SphereGeometry(1,12,10);

function finger(parent, landmarks, radius, polish=true) {
  const points=landmarks.map(([x,y,profile])=>point([x,y,y<190 ? profile-16 : profile]));
  const curve=new T.CatmullRomCurve3(points);
  const length=16, around=10;
  const basis=curve.computeFrenetFrames(length,false), vertices=[],indices=[];
  for(let j=0;j<=length;j++) {
    const t=j/length, center=curve.getPointAt(t);
    const width=radius*(1-.32*t)*(1+.08*Math.sin(t*Math.PI*3));
    for(let i=0;i<=around;i++) {
      const a=2*Math.PI*i/around;
      const offset=basis.normals[j].clone().multiplyScalar(Math.cos(a)*width)
        .addScaledVector(basis.binormals[j],Math.sin(a)*width);
      vertices.push(...center.clone().add(offset).toArray());
      if(i&&j){const b=j*(around+1)+i;indices.push(b-1,b-around-2,b,b,b-around-2,b-around-1);}
    }
  }
  const mesh=new T.BufferGeometry();
  mesh.setIndex(indices);mesh.setAttribute('position',new T.Float32BufferAttribute(vertices,3));mesh.computeVertexNormals();
  parent.add(new T.Mesh(mesh,skin));
  const end=points.at(-1);
  const cap=new T.Mesh(tip,skin);cap.position.copy(end);cap.scale.setScalar(radius*.7);parent.add(cap);
  if(polish){
    const direction=curve.getTangentAt(.999).normalize();
    const accent=new T.Mesh(tip,nail);
    accent.position.copy(end).addScaledVector(direction,-radius*.52);
    accent.position.z+=radius*.6;
    accent.scale.set(radius*.43,radius*.66,radius*.17);
    accent.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),direction);
    parent.add(accent);
  }
}

// A bent elbow and the inside fold of its detached kimono sleeve are visible
// between the silhouettes at three-quarter angles. Sweep the fold through
// both sections so the upper arm stays joined all the way to the wrist.
function sleeveLining(root) {
  const joints=[[211,197,666],[198,214,649],[180,233,628],[168,240,615],[153,225,594],[152,202,586],[158,177,584]];
  const radii=[.066,.072,.084,.092,.090,.077,.053];
  const curve=new T.CatmullRomCurve3(joints.map(point));
  const sections=36, sides=16, positions=[], indices=[], colors=[];
  const frame=curve.computeFrenetFrames(sections,false);
  const skinColor=new T.Color(0xf1d1b9), lining=new T.Color(0x19595e);
  for(let i=0;i<=sections;i++){
    const t=i/sections;
    const center=curve.getPointAt(t), u=t*(radii.length-1), j=Math.min(radii.length-2,Math.floor(u));
    const r=T.MathUtils.lerp(radii[j],radii[j+1],u-j);
    const color=skinColor.clone().lerp(lining,T.MathUtils.smoothstep(t,.36,.41));
    for(let k=0;k<=sides;k++){
      const a=2*Math.PI*k/sides;
      positions.push(...center.clone().addScaledVector(frame.normals[i],r*Math.cos(a))
        .addScaledVector(frame.binormals[i],r*Math.sin(a)).toArray());
      colors.push(color.r,color.g,color.b);
      if(i&&k){const b=i*(sides+1)+k;indices.push(b-1,b-sides-2,b,b,b-sides-2,b-sides-1);}
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const liningMesh=new T.Mesh(geometry,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  liningMesh.name='Bent elbow inside the raised sleeve';root.add(liningMesh);
}

export function addDetails(root) {
  sleeveLining(root);
  const hand=new T.Group();hand.name='Articulated fingers';root.add(hand);
  finger(hand,[[167,151,582],[179,141,592],[193,128,605],[201,119,612]],.014);
  finger(hand,[[174,153,588],[185,150,600],[202,148,617],[213,146,626]],.014);
  finger(hand,[[174,156,589],[184,156,596],[191,160,604],[186,162,600]],.016,false);
  finger(hand,[[171,161,584],[180,163,592],[184,167,597],[180,168,594]],.015,false);
  finger(hand,[[160,159,579],[168,165,585],[182,173,594],[187,176,598]],.016);
  for(let i=0;i<4;i++) {
    const x=373+5.6*i, end=508+5*Math.sin(Math.PI*i/3), d=682+4*i;
    finger(hand,[[x,495,d],[x+.5,503,d+.5],[x-.5,end,d-1]],.0115-i*.0004);
  }
}
