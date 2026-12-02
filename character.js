import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const palette = {
  skin: 0xffd7bd, blush: 0xe99b87, mouth: 0xa15457, white: 0xfff8ef,
  hair: 0x231734, plum: 0x39234e, shine: 0x59416e, blue: 0x687fd3, ice: 0x9caeea,
  iris: 0x118f8a, mint: 0x80e5c6, black: 0x252330, navy: 0x363041,
  teal: 0x14676a, silk: 0x27969e, light: 0x95d3d0, gold: 0xe2aa72,
  pale: 0xf5c897, lilac: 0xa277cb, fur: 0xb77e52, cream: 0xf4d5a5,
};
const materials = Object.fromEntries(Object.entries(palette).map(([key, color]) => [
  key, new T.MeshToonMaterial({ color, side: T.DoubleSide }),
]));
const bands = new T.DataTexture(new Uint8Array([90, 164, 223, 255]), 4, 1, T.RedFormat);
bands.minFilter = T.NearestFilter;
bands.magFilter = T.NearestFilter;
bands.needsUpdate = true;
Object.values(materials).forEach(material => { material.gradientMap = bands; });

const sphere = new T.SphereGeometry(1, 24, 16);
const v = point => new T.Vector3(...point);

function group(parent, x = 0, y = 0, z = 0) {
  const result = new T.Group();
  result.position.set(x, y, z);
  parent.add(result);
  return result;
}

function mesh(parent, geometry, color) {
  const object = new T.Mesh(geometry, materials[color]);
  parent.add(object);
  return object;
}

function oval(parent, color, x, y, z, rx, ry, rz, tilt = 0) {
  const object = mesh(parent, sphere, color);
  object.position.set(x, y, z);
  object.scale.set(rx, ry, rz);
  object.rotation.z = tilt;
  return object;
}

function grid(parent, colors, rows, columns, sample, band) {
  const positions = [];
  const indices = [];
  const geometry = new T.BufferGeometry();
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= columns; j++) positions.push(...sample(i / rows, j / columns));
  }
  for (let i = 0; i < rows; i++) {
    const start = indices.length;
    for (let j = 0; j < columns; j++) {
      const a = i * (columns + 1) + j;
      const b = a + columns + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
    if (band) {
      const materialIndex = band((i + .5) / rows);
      const previous = geometry.groups.at(-1);
      if (previous?.materialIndex === materialIndex) previous.count += indices.length - start;
      else geometry.addGroup(start, indices.length - start, materialIndex);
    }
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normal = geometry.attributes.normal;
  const seam = new T.Vector3();
  const other = new T.Vector3();
  for (let i = 0; i <= rows; i++) {
    const left = i * (columns + 1);
    const right = left + columns;
    seam.fromBufferAttribute(normal, left).add(other.fromBufferAttribute(normal, right)).normalize();
    normal.setXYZ(left, seam.x, seam.y, seam.z);
    normal.setXYZ(right, seam.x, seam.y, seam.z);
  }
  const object = new T.Mesh(geometry, Array.isArray(colors) ? colors.map(color => materials[color]) : materials[colors]);
  parent.add(object);
  return object;
}

// Rings are ordered from bottom to top, with elliptic width and depth.
function profile(parent, colors, rings, { folds = 0, wave = 0, edge = 0, band } = {}) {
  const outline = new T.CatmullRomCurve3(rings.map(([y, x, z]) => v([y, x, z])));
  return grid(parent, colors, 40, 48, (t, u) => {
    const { x: y, y: radiusX, z: radiusZ } = outline.getPoint(t);
    const angle = u * Math.PI * 2;
    const factor = 1 + folds * Math.cos(wave * angle) * (1 - t);
    return [Math.max(.001, radiusX) * Math.cos(angle) * factor,
      y + edge * Math.cos(wave * angle) * (1 - t) ** 3,
      Math.max(.001, radiusZ) * Math.sin(angle) * factor];
  }, band);
}

function cord(parent, color, points, radius = .019, closed = false) {
  const path = new T.CatmullRomCurve3(points.map(v), closed);
  return mesh(parent, new T.TubeGeometry(path, Math.max(10, points.length * 4), radius, 7, closed), color);
}

// Shaped cross sections follow the centerline of each lock, tail or fabric fold.
function sweep(parent, colors, points, sections, band) {
  const path = new T.CatmullRomCurve3(points.map(v));
  return grid(parent, colors, 38, 14, (t, u) => {
    const center = path.getPoint(t);
    const dir = path.getTangent(t);
    const widthAxis = new T.Vector3(-dir.y, dir.x, 0).normalize();
    if (widthAxis.lengthSq() < .01) widthAxis.set(1, 0, 0);
    const depthAxis = widthAxis.clone().cross(dir).normalize();
    const section = t * (sections.length - 1);
    const i = Math.min(Math.floor(section), sections.length - 2);
    const width = T.MathUtils.lerp(sections[i][0], sections[i + 1][0], section - i);
    const depth = T.MathUtils.lerp(sections[i][1], sections[i + 1][1], section - i);
    const angle = u * Math.PI * 2;
    return center.addScaledVector(widthAxis, width * Math.cos(angle)).addScaledVector(depthAxis, depth * Math.sin(angle)).toArray();
  }, band);
}

function ribbon(parent, color, points, widths) {
  return sweep(parent, color, points, widths.map(width => [width, Math.max(.012, width * .23)]));
}

function joint(parent, color, start, end, width, depth = width) {
  const from = v(start);
  const to = v(end);
  const center = from.clone().lerp(to, .5);
  const part = oval(parent, color, ...center.toArray(), width, from.distanceTo(to) / 2 + width * .39, depth);
  part.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), to.sub(from).normalize());
  return part;
}

function headModel(root) {
  const head = group(root, 0, 5.73, .045);
  profile(head, 'skin', [
    [-.53,.025,.1],[-.48,.23,.24],[-.38,.405,.39],[-.20,.548,.48],
    [.06,.604,.49],[.30,.573,.478],[.49,.446,.4],[.592,.20,.20],[.61,.002,.002],
  ]);
  oval(head, 'hair', 0, .24, -.125, .64, .54, .505);
  oval(head, 'plum', 0, .855, -.08, .27, .075, .22, -.15);
  const blinks = [];
  for (const side of [-1, 1]) {
    oval(head, 'skin', side * .55, -.06, .015, .106, .177, .115, side * .19);
    oval(head, 'blush', side * .594, -.063, .083, .044, .099, .037, side * .21);

    const ear = group(head, side * .438, .57, -.045);
    const twist = side * -.43;
    ear.rotation.z = twist;
    sweep(ear, 'fur', [[0,-.08,0],[side*.013,.10,.002],[side*.045,.31,-.02],[side*.035,.47,-.05]],
      [[.215,.11],[.19,.104],[.097,.065],[.003,.004]]);
    sweep(ear, 'cream', [[0,-.048,.074],[side*.015,.12,.081],[side*.035,.30,.047],[side*.03,.403,.007]],
      [[.158,.055],[.126,.046],[.061,.033],[.002,.002]]);
    for (let i = 0; i < 3; i++) {
      ribbon(ear, 'pale', [[-.058+i*.054,-.02,.115],[-.085+i*.056,.105,.127],[-.105+i*.061,.205+i*.024,.091]], [.047,.052,.001]);
    }

    const eye = group(head, side * .252, -.012, .429);
    eye.rotation.y = side * .28;
    eye.rotation.z = side * .105;
    oval(eye, 'hair', 0, .008, 0, .174, .124, .045);
    oval(eye, 'white', 0, -.013, .021, .157, .106, .042);
    oval(eye, 'iris', -.01, -.01, .054, .103, .109, .026);
    oval(eye, 'mint', -.011, -.047, .071, .081, .051, .016);
    oval(eye, 'black', -.01, .014, .075, .044, .073, .018);
    oval(eye, 'white', -.042, .042, .091, .031, .036, .011);
    oval(eye, 'white', .04, -.045, .086, .015, .019, .008);
    cord(eye, 'hair', [[-.177,.025,.012],[-.116,.096,.047],[.015,.116,.049],[.126,.075,.039],[.186,.033,.011]], .015);
    cord(eye, 'hair', [[side*.118,.075,.038],[side*.162,.071,.028],[side*.202,.085,.012]], .014);
    blinks.push(eye);
    cord(head, 'plum', [[side*.105,.182,.471],[side*.216,.208,.457],[side*.332,.194,.406],[side*.406,.172,.365]], .015);
    const cheek = oval(head, 'blush', side*.352, -.17, .383, .069,.024,.017, side*.13);
    cheek.rotation.y = side * .42;
  }
  sweep(head, 'skin', [[0,-.045,.45],[0,-.151,.49],[0,-.195,.46]], [[.035,.021],[.056,.041],[.032,.014]]);
  cord(head, 'mouth', [[-.093,-.275,.424],[-.041,-.286,.441],[.019,-.287,.443],[.078,-.271,.43]], .009);

  const bangs = [
    ['plum', [[-.04,.695,-.11],[-.21,.59,.31],[-.411,.39,.432],[-.501,.11,.404],[-.51,-.105,.288]]],
    ['hair', [[-.033,.694,-.08],[-.12,.58,.366],[-.228,.38,.487],[-.31,.216,.47],[-.381,.137,.408]]],
    ['hair', [[.02,.69,-.07],[0,.59,.36],[-.053,.412,.509],[-.096,.232,.495],[-.16,.132,.463]]],
    ['plum', [[.047,.68,-.01],[.105,.565,.358],[.116,.39,.51],[.16,.223,.491],[.219,.157,.452]]],
    ['hair', [[.107,.672,-.05],[.224,.54,.329],[.278,.346,.459],[.367,.181,.387],[.434,.121,.332]]],
    ['plum', [[.135,.644,-.105],[.39,.48,.241],[.51,.264,.327],[.52,-.02,.235],[.48,-.256,.175]]],
  ];
  for (const [index, [color, points]] of bangs.entries()) {
    sweep(head, color, points, [[.102,.057],[.143,.075],[.105,.058],[.058,.039],[.001,.003]]);
    const streak = points.slice(1).map(([x,y,z]) => [x-.013,y+.025,z+.062]);
    ribbon(head, index % 2 ? 'plum' : 'shine', streak, [.014,.025,.014,.001]);
  }
  for (const s of [-1, 1]) {
    ribbon(head, 'hair', [[s*.4,.48,-.225],[s*.591,.25,-.03],[s*.578,-.126,.17],[s*.461,-.398,.225],[s*.369,-.538,.175]], [.128,.125,.10,.071,.002]);
    ribbon(head, s > 0 ? 'blue' : 'plum', [[s*.42,.48,-.243],[s*.622,.28,-.046],[s*.599,-.10,.193],[s*.493,-.32,.248],[s*.414,-.435,.249]], [.025,.028,.022,.015,.001]);
  }
  ribbon(head, 'plum', [[-.09,.65,-.28],[-.39,.6,-.353],[-.602,.35,-.226],[-.733,.14,.024],[-.705,-.023,.221]], [.018,.025,.03,.019,.001]);
  ribbon(head, 'hair', [[.13,.65,-.26],[.46,.51,-.36],[.667,.21,-.18],[.72,-.04,.04],[.666,-.23,.139]], [.021,.025,.024,.018,.001]);

  const pony = group(head, .30, .47, -.42);
  oval(pony, 'black', 0,0,0,.22,.22,.16);
  cord(pony, 'blue', [[-.195,-.029,.02],[-.16,.13,.12],[.009,.202,.127],[.164,.13,.112],[.20,-.012,.035]], .033);
  const locks = [
    ['hair', [[0,.001,-.02],[.28,.075,-.16],[.48,-.23,-.28],[.57,-.69,-.29],[.86,-1.14,-.175],[.82,-1.51,-.07],[1.06,-1.93,.01],[.97,-2.19,.09],[.76,-2.25,.09]], .255],
    ['plum', [[-.055,.015,-.12],[.17,.035,-.29],[.25,-.38,-.39],[.45,-.83,-.38],[.67,-1.17,-.26],[.54,-1.54,-.21],[.64,-1.86,-.05],[.49,-2.09,.015],[.4,-2.035,.05]], .204],
    ['plum', [[.11,.018,.013],[.392,.059,-.019],[.548,-.325,-.09],[.703,-.67,-.152],[.994,-1.021,-.116],[.965,-1.345,-.025],[1.154,-1.66,.072],[1.091,-1.915,.124],[.944,-2.04,.136]], .139],
    ['blue', [[.016,.05,.075],[.234,.038,.034],[.343,-.312,.019],[.451,-.711,.035],[.71,-1.059,.02],[.688,-1.398,.07],[.868,-1.759,.12],[.784,-2.021,.144],[.69,-2.12,.139]], .116],
    ['ice', [[.065,.042,.091],[.259,.019,.086],[.367,-.305,.071],[.487,-.688,.089],[.731,-1.062,.088],[.717,-1.392,.119],[.894,-1.756,.177],[.801,-2.025,.19],[.699,-2.104,.159]], .039],
    ['shine', [[.081,.098,-.13],[.39,.087,-.188],[.564,-.19,-.302],[.701,-.605,-.353],[.964,-.857,-.266],[1.185,-1.067,-.122],[1.143,-1.341,.007],[1.011,-1.475,.109]], .032],
    ['blue', [[-.08,-.04,-.127],[.019,-.263,-.34],[.139,-.623,-.446],[.344,-1.04,-.408],[.375,-1.407,-.307],[.601,-1.778,-.165],[.554,-2.04,-.05],[.458,-2.148,.016]], .049],
  ];
  for (const [color, points, width] of locks) {
    sweep(pony, color, points, [[width*.61,width*.40],[width,width*.63],[width*.84,width*.58],[width*.73,width*.52],[width*.47,width*.38],[.001,.001]]);
  }
  const forelock = group(head, .43, -.166, .207);
  ribbon(forelock, 'plum', [[.012,.11,-.026],[-.076,-.298,.06],[-.268,-.569,.185],[-.089,-.945,.29],[-.232,-1.204,.348],[-.142,-1.334,.283]], [.054,.081,.099,.086,.049,.001]);
  ribbon(forelock, 'shine', [[.008,.087,.013],[-.046,-.298,.101],[-.24,-.57,.235],[-.063,-.938,.332],[-.208,-1.205,.382],[-.138,-1.327,.3]], [.011,.019,.024,.023,.014,.001]);
  ribbon(head, 'hair', [[-.479,.04,.16],[-.534,-.414,.163],[-.631,-.741,.266],[-.594,-.934,.325],[-.50,-.972,.332]], [.048,.056,.058,.034,.001]);
  return { head, pony, forelock, blinks };
}

function skirt(root) {
  const tiers = [
    { y: 2.91, width: .81, depth: .58, colors: ['lilac','white'], trim: .07 },
    { y: 3.01, width: .86, depth: .61, colors: ['lilac','white'], trim: .085 },
    { y: 3.13, width: .91, depth: .65, colors: ['navy','gold','teal'], trim: .15 },
  ];
  for (const { y, width, depth, colors, trim } of tiers) {
    profile(root, colors, [[y,width,depth],[y+.18,width*.94,depth*.91],[3.65,.57,.417],[4.04,.39,.307]], {
      wave: 9, folds: .091, edge: .085,
      band: t => t < trim ? 0 : colors.length === 3 && t < trim+.06 ? 1 : colors.length-1,
    });
  }
  const flaps = [
    ['white', [[-.24,3.78,.394],[-.448,3.61,.585],[-.66,3.41,.64],[-.687,3.18,.566]], [.12,.23,.227,.001]],
    ['pale', [[-.17,3.8,.49],[-.138,3.59,.67],[-.212,3.34,.742],[-.058,3.02,.622]], [.14,.207,.234,.001]],
    ['white', [[-.226,3.69,.546],[-.164,3.54,.717],[-.198,3.377,.796],[-.12,3.151,.723]], [.108,.168,.178,.001]],
    ['black', [[.499,3.76,-.192],[.721,3.45,-.31],[.804,3.16,-.314],[.655,2.7,-.27]], [.085,.164,.163,.001]],
    ['white', [[.53,3.45,-.106],[.796,3.22,-.259],[.781,2.98,-.363],[.712,2.765,-.345]], [.125,.16,.136,.001]],
  ];
  for (const [color, points, widths] of flaps) ribbon(root, color, points, widths);
}

function bow(parent, color, edge, scale = 1) {
  const knot = group(parent, 0, 0, .026);
  knot.scale.setScalar(scale);
  for (const side of [-1, 1]) {
    ribbon(knot, color, [[0,0,0],[side*.24,.105,.007],[side*.42,.17,-.034],[side*.465,.19,-.10]], [.062,.17,.171,.101]);
    ribbon(knot, color, [[0,-.024,.035],[side*.17,-.19,.014],[side*.26,-.294,-.13],[side*.35,-.38,-.15]], [.073,.123,.111,.001]);
  }
  oval(knot, edge, 0,0,.071,.084,.081,.061);
  return knot;
}

function loops(parent, color, size) {
  for (const s of [-1, 1]) {
    cord(parent, color, [[0,0,0],[s*.54*size,.82*size,.015],[s*.93*size,.54*size,.023],[s*.64*size,.12*size,.03]], .09*size, true);
    const end = [s*.79*size,-1.67*size,.02];
    cord(parent, color, [[0,0,0],[s*.24*size,-.57*size,.015],[s*.55*size,-1.38*size,.02],end], .078*size);
    for (let i = -1; i <= 1; i++) {
      cord(parent, color, [end,[end[0]+s*.050+i*.017,end[1]-.062,.026],[end[0]+s*.078+i*.021,end[1]-.085,.045]], .011);
    }
  }
}

function torso(root) {
  profile(root, 'skin', [
    [3.69,.47,.36],[3.91,.379,.295],[4.24,.365,.28],[4.52,.48,.319],
    [4.79,.531,.357],[4.97,.554,.265],[5.12,.25,.19],[5.16,.165,.155],
  ]);
  joint(root, 'skin', [0,5.036,-.005],[0,5.441,.026], .165,.145);
  profile(root, 'teal', [[4.05,.389,.308],[4.34,.422,.33],[4.59,.514,.392],[4.77,.528,.375],[4.85,.479,.318]]);
  profile(root, ['black','gold','navy'], [[3.69,.462,.359],[3.79,.45,.356],[4.11,.415,.333],[4.27,.44,.35],[4.37,.46,.352]], {
    band: t => t < .075 || t > .89 ? 0 : t < .84 ? 1 : 2,
  });
  ribbon(root, 'light', [[.275,5.19,.045],[.195,4.97,.212],[.014,4.816,.368],[-.189,4.638,.379],[-.35,4.47,.326]], [.09,.101,.101,.101,.04]);
  ribbon(root, 'silk', [[-.24,5.16,.059],[-.166,4.948,.242],[-.015,4.773,.398],[.185,4.63,.4],[.391,4.52,.268]], [.105,.103,.13,.12,.009]);
  cord(root, 'gold', [[.268,5.205,.139],[.186,4.991,.29],[.004,4.832,.436],[-.18,4.697,.451],[-.33,4.54,.335]], .012);
  for (const s of [-1, 1]) {
    cord(root, 'gold', [[s*.112,4.541,.439],[s*.158,4.615,.445],[s*.236,4.634,.408],[s*.259,4.581,.392],[s*.223,4.552,.407],[s*.19,4.571,.425]], .012);
  }
  const front = group(root, -.19,3.997,.446);
  const knot = bow(front, 'black', 'gold', 1.04);
  knot.rotation.z = -.32;
  ribbon(knot, 'gold', [[-.018,.1,.023],[-.183,.153,.03],[-.326,.217,.031],[-.439,.335,-.019]], [.045,.096,.118,.015]);
  loops(group(knot, -.027,.09,.124), 'silk', .255);
  const collar = group(root,-.15,4.54,.425);
  loops(collar, 'black', .141);
  const back = group(root,0,3.989,-.366);
  back.rotation.y = Math.PI;
  bow(back,'black','gold',.97);
  loops(group(back,0,.01,.14),'silk',.211);
}

function waves(parent) {
  // Offset rows of three concentric arcs, embroidered on the front sleeve panel.
  for (let row = 0; row < 6; row++) {
    const y = -.22 - row*.095;
    for (let col = 0; col < 3; col++) {
      const x = (col-1)*.151 + (row%2 ? -.025 : .025);
      for (const radius of [.029,.047,.065]) {
        const points = [];
        for (let i = 0; i <= 8; i++) {
          const angle = .17 + i/8*(Math.PI-.34);
          const px = x + Math.cos(angle)*radius;
          const py = y + Math.sin(angle)*radius;
          points.push([px,py,.258 - px*px*.49]);
        }
        cord(parent, 'light', points, .0037);
      }
    }
  }
}

function sleeves(root) {
  const shoulder = group(root);
  joint(shoulder,'skin',[-.39,4.983,.017],[-.765,4.579,.007],.165,.166);
  joint(shoulder,'black',[-.544,4.822,.02],[-.761,4.591,.018],.174,.175);
  joint(shoulder,'skin',[-.775,4.577,.028],[-1.087,4.806,.112],.117,.113);
  joint(shoulder,'skin',[.4,4.983,.008],[.773,4.545,.012],.167,.165);
  joint(shoulder,'black',[.574,4.8,.025],[.76,4.58,.02],.174,.177);
  joint(shoulder,'skin',[.773,4.57,.02],[1.069,3.942,.033],.122,.117);
  joint(shoulder,'skin',[1.069,3.942,.033],[1.161,3.303,.12],.104,.1);

  const ornaments = [];
  for (const s of [-1,1]) {
    const drape = group(root,s * (s < 0 ? .922 : .84),s < 0 ? 4.64 : 4.477, .059);
    drape.rotation.z = s * .46;
    sweep(drape,'teal',[[0,.185,0],[0,-.1,0],[0,-.439,0],[.017,-.777,-.015],[.031,-.9,-.028]],
      [[.156,.125],[.32,.211],[.327,.247],[.255,.167],[.019,.022]]);
    sweep(drape,'silk',[[.004,-.105,.167],[.002,-.344,.217],[.005,-.62,.19],[.023,-.788,.105]],
      [[.116,.047],[.266,.051],[.236,.047],[.018,.007]]);
    const embroidery = group(drape);
    waves(embroidery);
    const tie = group(drape,0,.034,.179);
    bow(tie,'teal','black',.59);
    loops(group(tie,0,.002,.109),'black',.144);
    ornaments.push({ group: drape, angle: drape.rotation.z });
  }
  const cuff = group(root,1.17,3.415,.061);
  cuff.rotation.z = .34;
  bow(cuff,'teal','silk',.63);
  const raisedCuff = group(root,-1.095,4.869,.132);
  raisedCuff.rotation.z = -.46;
  bow(raisedCuff,'teal','silk',.66);

  oval(root,'skin',1.184,3.247,.149,.103,.134,.061,.27);
  for (let i = 0; i < 4; i++) {
    const x = 1.126 + i*.037;
    joint(root,'skin',[x,3.214,.167],[x+.032,3.102+i*.019,.204],.022,.024);
    oval(root,'silk',x+.032,3.105+i*.019,.224,.013,.019,.007,-.21);
  }
  oval(root,'skin',-1.128,4.966,.229,.111,.151,.061,-.56);
  const fingers = [
    [[-1.135,5.044,.24],[-1.026,5.199,.263],[-.91,5.333,.28]],
    [[-1.08,5.022,.252],[-.944,5.066,.273],[-.80,5.121,.274]],
    [[-1.068,4.992,.253],[-.967,5.018,.28],[-.953,4.967,.295]],
    [[-1.098,4.965,.252],[-1.01,4.976,.29],[-1.009,4.92,.303]],
    [[-1.185,4.947,.244],[-1.131,4.896,.287],[-1.073,4.911,.298]],
  ];
  for (const finger of fingers) cord(root,'skin',finger,.027);
  return ornaments;
}

function legs(root) {
  for (const s of [-1,1]) {
    const leg = group(root,s*.262,0,s > 0 ? .01 : -.075);
    leg.rotation.z = s > 0 ? .025 : -.018;
    joint(leg,'skin',[0,3.181,0],[0,2.518,.053],.233,.219);
    profile(leg,'white',[[.48,.095,.102],[.99,.126,.13],[1.43,.177,.162],[1.91,.162,.144],[2.18,.175,.171],[2.54,.197,.177]]);
    profile(leg, s < 0 ? 'navy' : 'white', [[2.48,.2,.185],[2.54,.199,.185],[2.568,.197,.182]]);
    const upperTrim = group(leg,0,2.542,.183);
    cord(upperTrim,s<0 ? 'black' : 'white',[[-.094,-.024,-.018],[-.024,.022,.031],[.007,.112,.04],[-.014,.166,.019],[-.054,.13,.019],[-.036,.065,.037],[.069,-.022,.012]],.026);
    profile(leg,['black','navy'], [[.335,.113,.122],[.45,.158,.165],[.575,.173,.164],[.68,.235,.201],[.837,.242,.227],[1.078,.226,.205],[1.35,.201,.187],[1.635,.176,.162],[1.704,.185,.165]],{
      wave: 5, folds: .23, edge: .039, band: t => t > .75 ? 0 : 1,
    });
    cord(leg,'teal',[[-.17,1.563,0],[-.12,1.531,.131],[0,1.528,.17],[.133,1.55,.143],[.185,1.572,0],[.135,1.558,-.125],[0,1.541,-.163],[-.133,1.55,-.118]],.019,true);
    loops(group(leg,s*.139,1.553,.133),'teal',.183);
    joint(leg,'skin',[0,.394,.02],[0,.173,.10],.101,.105);
    oval(leg,'black',0,.094,.121,.147,.087,.274);
    oval(leg,'skin',0,.159,.147,.122,.075,.226);
    cord(leg,'plum',[[-.106,.19,.061],[-.081,.232,.144],[0,.209,.225],[.081,.23,.144],[.112,.201,.073]],.033);
    cord(leg,'plum',[[.083,.186,.09],[.087,.26,.017],[.07,.347,-.029]],.023);
    for (let i = 0; i < 5; i++) {
      const x = (i-2)*.038;
      const z = .347-Math.abs(x)*.35 + s*x*.15;
      oval(leg,'skin',x,.157,z,.025,.029,.032);
      oval(leg,'silk',x,.181,z+.008,.015,.008,.016);
    }
  }
}

function tailModel(root) {
  const tail = group(root,.236,3.849,-.373);
  const spine = [[0,0,0],[.29,-.18,-.339],[.721,-.516,-.459],[1.024,-.992,-.32],[1.112,-1.449,-.17],[.961,-1.909,-.064],[.707,-2.09,-.023]];
  const widths = [[.101,.106],[.225,.201],[.331,.249],[.321,.226],[.216,.16],[.077,.079],[.001,.001]];
  sweep(tail,['fur','gold','cream'],spine,widths,t => t < .46 ? 0 : t < .61 ? 1 : 2);
  for (const side of [-1,1]) {
    ribbon(tail,'cream',[[.93,-.92,-.32+side*.176],[1.192,-1.273,-.22+side*.123],[1.131,-1.692,-.11+side*.077],[.798,-2.039,-.015]], [.001,.093,.119,.001]);
    ribbon(tail,'pale',[[.863,-.62,-.411+side*.173],[.947,-.951,-.34+side*.226],[1.054,-1.288,-.22+side*.197],[1.003,-1.592,-.149+side*.04]], [.003,.036,.051,.001]);
  }
  return tail;
}

function mergeMeshes(parent) {
  const batches = new Map();
  for (const child of [...parent.children]) {
    if (child.isGroup) mergeMeshes(child);
    if (!child.isMesh || Array.isArray(child.material)) continue;
    const siblings = batches.get(child.material) ?? [];
    siblings.push(child);
    batches.set(child.material, siblings);
  }
  for (const [material, siblings] of batches) {
    if (siblings.length < 2) continue;
    const geometries = siblings.map(child => {
      child.updateMatrix();
      const geometry = child.geometry.clone().applyMatrix4(child.matrix);
      geometry.deleteAttribute('uv');
      return geometry;
    });
    const combined = mergeGeometries(geometries);
    parent.remove(...siblings);
    parent.add(new T.Mesh(combined, material));
  }
}

export function createCharacter() {
  const root = new T.Group();
  const tail = tailModel(root);
  legs(root);
  torso(root);
  skirt(root);
  const ornaments = sleeves(root);
  const { head, pony, forelock, blinks } = headModel(root);
  mergeMeshes(root);
  function animate(time) {
    const cycle = time % 4.45;
    const blink = cycle > 4.22 ? Math.sin((cycle - 4.22)/.23*Math.PI)**2 : 0;
    blinks.forEach(eye => { eye.scale.y = 1 - blink*.94; });
    head.rotation.z = .021 * Math.sin(time*1.55);
    pony.rotation.z = .045 * Math.sin(time*2.12+.38);
    pony.rotation.x = .036 * Math.sin(time*1.73);
    forelock.rotation.z = .029 * Math.sin(time*2.19+.34);
    tail.rotation.y = .107 * Math.sin(time*1.8);
    tail.rotation.z = .049 * Math.sin(time*1.52);
    ornaments.forEach(({group,angle}, index) => {
      group.rotation.z = angle + (time ? .033 * Math.sin(time*1.8 + index) : 0);
    });
    root.position.y = time ? .013 * Math.sin(time*1.7) : 0;
    if (!time) {
      pony.rotation.z = 0;
      forelock.rotation.z = 0;
    }
  }
  return { root, animate };
}
