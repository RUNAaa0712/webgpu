import * as T from 'three';

// Reference x and y are frontal landmarks. Profile x determines depth in the
// side drawing. Both sets of landmarks are measured in the original artwork.
function point(x, y, profileX) {
  const z = (437 - profileX) * 1.39 / 215;
  const scale = 1 - z / 13.8;
  return new T.Vector3(.025 + ((x - 544) / 215 - .025) * scale,
    3.35 + ((1435 - y) / 215 - 3.35) * scale, z);
}

const colors = {
  hair: 0x39273e, ribbon: 0x292334, skin: 0xffdec4, nail: 0x378e93, sole: 0x302a34, soleEdge: 0x45404a,
  strap: 0x654075, lilac: 0x9966a3, black: 0x302633, silk: 0x27777c,
  highlight: 0x68a5a3, bronze: 0xc59a69, gold: 0xe0b584,
};
const paint = Object.fromEntries(Object.entries(colors).map(([key, color]) =>
  [key, new T.MeshStandardMaterial({color, roughness: .85})]));
const sphere = new T.SphereGeometry(1, 20, 14);

function ellipsoid(parent, color, position, sizes) {
  const item = new T.Mesh(sphere, paint[color]);
  item.position.copy(position);
  item.scale.fromArray(sizes);
  parent.add(item);
  return item;
}

function cord(parent, color, controls, radius) {
  const path = new T.CatmullRomCurve3(controls.map(p => point(...p)));
  const line = new T.Mesh(new T.TubeGeometry(path, Math.max(18, controls.length * 7), radius, 9, false), paint[color]);
  parent.add(line);
  return line;
}

function fingertip(parent, path, radius, polish = false) {
  cord(parent, 'skin', path, radius);
  const tip = point(...path.at(-1));
  ellipsoid(parent, 'skin', tip, [radius, radius, radius]);
  if (polish) {
    const end = tip.clone().sub(point(...path.at(-2))).normalize();
    const nail = ellipsoid(parent, 'nail', tip.clone().addScaledVector(end, -radius * .33)
      .add(new T.Vector3(0, radius * .15, radius * .77)), [radius * .58, radius * .88, radius * .30]);
    nail.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), end);
  }
}

function hands(parent) {
  // Individual digits bridge the foreshortened palm to the peace-sign tips.
  fingertip(parent, [[409,235,324],[421,223,332],[439,207,345],[451,196,352]], .015, true);
  fingertip(parent, [[418,241,326],[436,239,338],[453,237,352],[469,233,365]], .015, true);
  fingertip(parent, [[422,243,330],[433,246,338],[440,250,343],[435,252,337]], .017);
  fingertip(parent, [[418,250,323],[428,253,332],[433,259,337],[429,261,331]], .016);
  fingertip(parent, [[397,257,309],[408,264,316],[423,272,327],[434,278,335]], .017, true);
  for (let i = 0; i < 4; i++) {
    const x = 747 + 7 * i;
    const side = 462 + 5.3 * i;
    const y = 742 + 4 * Math.sin(i * Math.PI / 3);
    fingertip(parent, [[x,724,side+2],[x+1,733,side+1],[x+2,y,side-1]],
      .0135 - .0008 * i, true);
  }
  fingertip(parent, [[741,716,464],[736,724,458],[737,731,456]], .016);
}

function ringSurface(parent, color, rings) {
  // Sections progress from heel to toe. Their vertical thickness is independent
  // of the width seen from the front, including at the broad end of the sandal.
  const count = 36;
  const positions = [], faces = [];
  for (let row = 0; row < rings.length; row++) {
    const [cx, cy, depth, width, height, shape] = rings[row];
    for (let j = 0; j <= count; j++) {
      const angle = j / count * Math.PI * 2;
      const sin = Math.sin(angle), cos = Math.cos(angle);
      const px = cx + width * Math.sign(cos) * Math.pow(Math.abs(cos), shape);
      const py = cy + height * Math.sign(sin) * Math.pow(Math.abs(sin), shape);
      positions.push(...point(px, py, depth).toArray());
      if (!row || !j) continue;
      const a = (row-1)*(count+1)+j-1, b = row*(count+1)+j-1;
      faces.push(a,b,a+1, a+1,b,b+1);
    }
  }
  for (const row of [0, rings.length-1]) {
    const ring = row * (count + 1);
    const index = positions.length / 3;
    positions.push(...point(...rings[row].slice(0,3)).toArray());
    for (let j=0;j<count;j++) {
      if (row===0) faces.push(index,ring+j,ring+j+1);
      else faces.push(index,ring+j+1,ring+j);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions,3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  const material = paint[color].clone();
  material.side = T.DoubleSide;
  parent.add(new T.Mesh(geometry,material));
}

function sandals(parent) {
  for (const [heelX, toeX, heel, toe, ankle, soleY, bootY] of [
    [537,500,461,326,419,1425,1307], [648,622,480,350,451,1421,1281],
  ]) {
    function center(t) { return T.MathUtils.lerp(heelX,toeX,t); }
    function depth(t) { return T.MathUtils.lerp(heel,toe,t); }
    const sole = [[0,17],[.045,27],[.17,29],[.32,25],[.48,26],[.66,34],[.78,37],[.89,34],[.97,22],[1,6]];
    ringSurface(parent, 'sole', sole.map(([t,w]) => [center(t),soleY-2-Math.max(0,t-.82)*18,
      depth(t),w,8.7,.5]));
    ringSurface(parent, 'soleEdge', sole.map(([t,w]) => [center(t),soleY-10-Math.max(0,t-.82)*18,
      depth(t),w*.98,2.0,.55]));
    const foot = [[.025,9,6],[.10,20,14],[.22,24,23],[.32,26,26],[.47,25,18],[.62,30,12],[.78,30,9],[.89,27,5],[.95,13,3]];
    ringSurface(parent, 'skin', foot.map(([t,w,h]) => [center(t),soleY-10-h,depth(t),w,h,.78]));
    const ankleX = center((heel-ankle)/(heel-toe));
    const start = point(ankleX,bootY-13,ankle);
    const end = point(ankleX,soleY-35,ankle+4);
    const ankleMesh = ellipsoid(parent,'skin',start.clone().lerp(end,.50),
      [.100,start.distanceTo(end)*.59,.113]);
    ankleMesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),start.sub(end).normalize());
    for (const s of [-1,1]) {
      const band = [[center(.27)+s*23,soleY-23,depth(.27)],[center(.47)+s*24,soleY-42,depth(.47)],
        [center(.64)+s*17,soleY-34,depth(.64)],[center(.79)+s*4,soleY-25,depth(.79)]];
      cord(parent,'strap',band,.021);
      cord(parent,'lilac',band.map(([x,y,z])=>[x,y-2.6,z-.3]),.0045);
    }
    cord(parent,'strap',[[ankleX+18,bootY+6,ankle+1],[ankleX+18,soleY-59,ankle+10],[center(.27)+23,soleY-24,depth(.27)]],.015);
    for (let i=0;i<5;i++) {
      const offset=(i-2)*10.3;
      const t=.926-Math.abs(i-1)*.017;
      const pos=point(center(t)+offset,soleY-17,depth(t));
      ellipsoid(parent,'skin',pos,[.027-i*.0018,.022-i*.001,.040-i*.002]);
      ellipsoid(parent,'nail',pos.clone().add(new T.Vector3(0,.016,.013)),[.015-i*.0008,.006,.014]);
    }
  }
}

function tie(parent, x, y, z, width, length, color, hanging = true) {
  for (const s of [-1,1]) {
    cord(parent,color,[[x,y,z],[x+s*width*.43,y-width*.69,z-2],[x+s*width*.89,y-width*.53,z-4],
      [x+s*width*.93,y-width*.15,z-3],[x+s*width*.45,y+width*.04,z-1],[x,y,z]],.0095);
    if (!hanging) continue;
    const ex=x+s*width*.59, ey=y+length, ez=z-4;
    cord(parent,color,[[x,y,z],[x+s*width*.22,y+length*.27,z-1],
      [x+s*width*.44,y+length*.70,z-4],[ex,ey,ez]],.009);
    ellipsoid(parent,color,point(ex,ey+2,ez),[.016,.019,.015]);
    for (let k=-2;k<=2;k++) {
      cord(parent,color,[[ex+k*.8,ey+3,ez],[ex+k*1.5+s*2,ey+10,ez-.6],
        [ex+k*2+s*3,ey+15+(k%2),ez-1.5]],.0055);
    }
  }
}

export function addDetails(root) {
  const group = new T.Group();
  group.name = 'Hands, footwear and knotted cords';
  root.add(group);
  // The gathered hair bridges the crown to the long locks at the nape.
  cord(group,'hair',[[581,106,471],[598,98,487],[613,95,499],[633,104,513],[650,119,520]],.121);
  const ribbon = ellipsoid(group,'ribbon',point(614,92,497),[.104,.145,.084]);
  ribbon.rotation.z = -.36;
  hands(group);
  sandals(group);
  // Front cords sit on the curved obi, with their free ends resting on the apron.
  tie(group,457,468,303,30,103,'silk');
  tie(group,505,484,470,29,51,'silk');
  tie(group,343,333,267,28,23,'black',false);
  tie(group,658,468,432,26,25,'black',false);
  tie(group,459,1082,384,20,78,'silk');
  tie(group,606,1048,389,24,75,'silk');
}
