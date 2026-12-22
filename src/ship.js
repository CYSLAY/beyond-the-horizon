// Survey craft. Distances are in ship-local units. Nose is -Z, dorsal is +Y.
function createShip(THREE) {
  const T = THREE, root = new T.Group();
  root.name = 'Surveyor 07';
  let seed = 73411;
  const rng = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  // Each surface stores albedo, roughness, metalness, self-illumination and seam width.
  const paint = (hex, r=.46, m=.24, lum=0, seam=.008) => [new T.Color(hex), r, m, lum, seam];
  const ice = paint(0xdedcd2), white = paint(0xbcc0c3), smoke = paint(0x96999c),
    gray = paint(0x757e83, .46,.42), heat = paint(0x30363d,.42,.61,0,.004),
    black = paint(0x151a22,.48,.28,0,.003), dark = paint(0x373e49,.4,.5),
    lead = paint(0x606c7b,.39,.66,0,.003), nickel = paint(0xb0aa9d,.31,.7,0,.003),
    gold = paint(0xad8052,.34,.65,0,.003), vermilion = paint(0xee4a18,.41,.26),
    ox = paint(0x87260e,.48,.42), glass = paint(0x12222e,.185,.57,0,.004),
    blueGlass = paint(0x2b4559,.21,.48,0,.004), obsidian=paint(0x080b12,.57,.2,0,0),
    lamp = paint(0xffba6e,.4,0,4,0), red = paint(0xff1d09,.4,0,7,0),
    green = paint(0x17ffce,.4,0,6,0), beacon = paint(0xe9f6ff,.4,0,5,0),
    azure = paint(0x096bff,.3,0,1.61,0), arc = paint(0x56d2ff,.3,0,2.76,0),
    core = paint(0xc0f8ff,.3,0,5.7,0);
  const {abs, sin, cos, PI} = Math;
  const pos=[], colors=[], panels=[], mat=[], idx=[], decalPos=[], decalUV=[];
  const lerp = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t);
  const dist = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  // Four distances preserve crisp panel lines across the diagonals of trapezoidal faces.
  function quad(a,b,c,d,M, width=M[4]) {
    const start=pos.length/3, albedo=M[0], tone=M[3]?1:.90+.17*rng();
    const u=dist(a,b),v=dist(b,c),w=dist(c,d),h=dist(d,a);
    pos.push(...a,...b,...c,...d);
    panels.push(0,0,u,h, u,0,0,v, w,v,0,0, 0,h,w,0);
    for(let i=0;i<4;i++) {
      colors.push(albedo.r*tone,albedo.g*tone,albedo.b*tone);
      mat.push(M[1],M[2],M[3],width);
    }
    idx.push(start,start+1,start+2,start,start+2,start+3);
  }
  function decal(a,b,c,d,code) {
    const l=code/4,r=l+.25;
    decalPos.push(...a,...b,...c,...a,...c,...d);
    decalUV.push(l,1,r,1,r,0,l,1,r,0,l,0);
  }
  // Sections run clockwise looking forward, starting at the port side of the roof.
  const section = (x,y,z,w,h,b=.32,f=.57) => [
    [x-w*(1-b),y+h,z],[x+w*(1-b),y+h,z],[x+w,y+h*f,z],[x+w,y-h*f,z],
    [x+w*(1-b),y-h,z],[x-w*(1-b),y-h,z],[x-w,y-h*f,z],[x-w,y+h*f,z]
  ];
  function cap(S, M) {
    const mid=lerp(S[0],S[S.length/2],.5);
    for(let i=0;i<S.length;i+=2) quad(S[i],S[i+1],S[(i+2)%S.length],mid,M,0);
  }
  function connect(A,B,M,width) {
    for(let i=0;i<A.length;i++){
      const j=(i+1)%A.length;
      quad(A[i],B[i],B[j],A[j],M[0] instanceof T.Color ? M : M[i],width);
    }
  }
  function loft(x,stations,palette,bevel,flat,closed=true) {
    let last;
    stations.forEach(([z,y,w,h,b=bevel,f=flat,dx=0],i)=>{
      const next=section(x+dx,y,z,w,h,b,f);
      if(last) connect(last,next,palette[i-1] || palette[palette.length-1]);
      else if(closed) cap(next,black);
      last=next;
    });
    if(closed) cap(last,dark);
  }
  function crate(x,y,z,w,h,l,M,b=.2) {
    const A=section(x,y,z-l*.5,w*.5,h*.5,b), B=section(x,y,z+l*.5,w*.5,h*.5,b);
    connect(A,B,M,0); cap(A,M); cap(B,M);
  }
  function ring(x,y,z,r,n=16) {
    return Array.from({length:n},(_,i)=>[x+r*cos(i*2*PI/n),y+r*sin(i*2*PI/n),z]);
  }
  const split=(top,shoulder,flank,lower=heat,bottom=black)=>[top,shoulder,flank,lower,bottom,lower,flank,shoulder];
  const shell=split(white,ice,smoke), armor=split(white,smoke,gray), stripe=split(vermilion,vermilion,ox);
  // Pressure hull and ablative nose.
  loft(0,[
    [-4.86,-.07,.075,.054],[-4.55,-.07,.35,.16],[-4.46,-.07,.394,.18],
    [-3.68,-.032,.62,.294],[-2.85,-.01,.757,.39],[-1.96,-.04,.886,.51],
    [-1.14,-.045,1.02,.55],[.14,-.072,1.058,.59],[1.42,-.06,1.048,.54],
    [2.18,-.094,.893,.45],[2.45,-.085,.77,.411],[2.99,-.059,.641,.335],
    [3.1,-.05,.628,.315]
  ],[heat,gray,shell,shell,armor,shell,shell,armor,armor,stripe,split(heat,gray,dark),black],.46,.31);
  // Long smoked canopy with inset arch frames.
  loft(0,[
    [-3.91,.211,.145,.02],[-3.65,.26,.292,.080],[-3.015,.405,.436,.266],
    [-2.967,.415,.445,.268],[-2.15,.485,.502,.324],[-1.82,.501,.515,.328],
    [-1.74,.499,.52,.332],[-1.29,.507,.553,.312],[-.89,.49,.576,.269],
    [-.798,.485,.573,.27],[-.33,.47,.552,.215]
  ],[heat,split(blueGlass,glass,glass),nickel,split(glass,blueGlass,glass),glass,heat,glass,glass,gray,white],.5,.26);
  // Dorsal avionics fairing and the recessed service channel.
  loft(0,[[-.52,.43,.57,.265],[-.16,.437,.577,.317],[.36,.423,.593,.344],
    [1.01,.411,.574,.306],[1.37,.39,.494,.255],[1.506,.375,.48,.235],[2.64,.248,.286,.132]],
    [shell,white,split(heat,white,smoke),white,stripe,split(heat,smoke,gray)],.4,.27);
  loft(0,[[.485,.73,.248,.049],[.625,.736,.256,.061],[1.008,.714,.241,.04],[1.085,.681,.225,.028]],
    [heat,black,dark]);
  for(let i=0;i<7;i++) crate(0,.79-i*.006,.6+i*.063,.406,.027,.022, i%2?lead:gray);
  for(let i=0;i<7;i++) crate(0,.604-i*.0296,1.62+i*.153,.47-i*.026,.039,.067,lead);
  // Keel and mechanical ballast at the base of the aft bulkhead.
  loft(0,[[-3.13,-.27,.378,.15],[-1.54,-.48,.609,.261],[.95,-.471,.708,.313],
    [2.015,-.419,.621,.228],[2.923,-.311,.422,.16]],[dark,gray,heat,black]);
  crate(0,-.067,3.111,.951,.42,.056,black);
  for(let j=0;j<7;j++)crate(0,-.205+j*.048,3.161,.39,.021,.075,lead);
  for(let s of [-1,1]){
    crate(s*.314,-.048,3.167,.14,.332,.128,gray);
    crate(s*.314,.006,3.24,.124,.062,.05,lamp);
    crate(s*.46,-.04,3.134,.054,.304,.065,nickel);
    for(let i=0;i<3;i++){
      const x=s*(.30+i*.108);
      crate(x,-.268,3.13,.065,.08,.09,heat);
    }
    for(let i=0;i<9;i++) {
      const z=.48+i*.171;
      crate(s*.722,.427-(z-.48)*.045,z,.222,.046,.12,i%3===0?black:heat);
      crate(s*.722,.454-(z-.48)*.045,z,.20,.031,.027,lead);
    }
    crate(s*.598,.41,1.346,.05,.098,1.83,nickel);
    crate(s*.818,.346,1.72,.041,.089,1.832,gold);
    // Microthruster ports and exposed oxidizer lines on the tail.
    for(let q=0;q<3;q++){
      const cx=s*(.498+.102*q),cy=.011-q*.032,z=3.123-q*.123;
      const front=ring(cx,cy,z-.364,.052,10),lip=ring(cx,cy,z+.101,.047,10);
      connect(front,lip,q%2?heat:lead); cap(lip,obsidian);
      connect(ring(cx,cy,z+.067,.059,10),ring(cx,cy,z+.085,.06,10),nickel);
    }
    // Thin dorsal antennas and a pair of aft flood lamps.
    crate(s*.543,.417,2.051,.101,.075,.361,heat);
    crate(s*.543,.434,2.245,.065,.048,.039,beacon);
  }
  // Swept lifting surfaces, split trailing edges and canted blades.
  const jets=[],glints=[];
  for(let s of [-1,1]){
    // Cross sections along the span. The chordwise bands define the ceramic skin.
    const span=[
      [.49,-3.47,2.10,-.036,.241],[1.177,-2.82,2.241,-.027,.27],
      [2.07,-1.761,2.388,-.021,.22],[2.326,-1.45,2.45,-.009,.196],
      [2.766,-.958,2.548,.015,.143],[3.164,-.477,2.65,.023,.116],
      [3.385,-.219,2.682,.036,.107],[3.941,.471,2.804,.064,.098],
      [4.11,.69,2.861,.074,.091],[4.194,.791,2.873,.079,.089],
      [4.653,1.401,2.996,.118,.079],[4.831,1.651,3.023,.133,.075],
      [5.0,1.873,3.061,.148,.068]
    ];
    const chords=[0,.064,.104,.25,.606,.732,.76,.914,.952,1];
    const foilHeight=[.07,.595,.762,.958,.962,.864,.819,.548,.419,.115];
    const foils=span.map(([x,f,r,y,h])=>{
      const side = sign=>chords.map((t,k)=>[s*x,y+sign*h*foilHeight[k],f+(r-f)*t]);
      return [...side(1),...side(-1).reverse()];
    });
    for(let i=1;i<foils.length;i++){
      const m = i===8||i===11 ? vermilion : i===9||i===12 ? heat : i===4 ? gray : i===7 ? ice : white;
      const elev=i===8?vermilion:i===11||i===12?heat:i%3===0?smoke:white;
      const top=[heat,i===3||i===7?vermilion:gray,m,m,i===4?heat:m,black,elev,i===12?heat:gray,dark];
      const bottom=[heat,lead,gray,gray,heat,black,gray,dark,heat];
      connect(foils[i-1],foils[i],[...top,black,...bottom.reverse(),heat]);
    }
    cap(foils[foils.length-1],gray);
    // Offset marker panels projected onto the airfoil.
    for(const [i,code] of [[6,s===1?0:1],[9,2]]){
      const panelPoint=(u,v)=>{
        const pt=lerp(lerp(foils[i][3],foils[i+1][3],u),lerp(foils[i][4],foils[i+1][4],u),v);
        pt[1]+=.008;return pt;
      };
      const u=s>0?.072:.928,v=1-u;
      decal(panelPoint(u,.28),panelPoint(v,.28),panelPoint(v,.97),panelPoint(u,.97),code);
    }
    // Electrical conduits under the wing hinges.
    for(let i=2;i<=10;i+=2){
      const [x,f,r,y,h]=span[i], z=f+(r-f)*.772;
      loft(s*x,[[z-.214,y,.043,h*.91],[z+.011,y,.068,h*1.06],[z+.235,y,.052,h*.716]],
        [heat,gray]);
    }
    // Wingtip maneuvering pods.
    loft(s*4.892,[[1.352,.138,.039,.042],[1.866,.158,.107,.118],[1.979,.158,.11,.121],
      [2.543,.154,.119,.133],[2.645,.158,.119,.134],[3.122,.158,.093,.092],[3.24,.158,.077,.087]],
      [lead,vermilion,white,black,gray,heat]);
    const tip=s<0?red:green;
    crate(s*4.892,.189,3.251,.139,.087,.044,tip);
    glints.push([s*4.892,.189,3.291,.255,tip]);
    crate(s*4.998,.211,2.549,.056,.113,.217,tip);
    // A thin antenna blade rises from each outboard pod.
    const winglet=[
      [[4.826,.209,2.153],[4.86,.191,3.062]],
      [[5.056,.508,2.821],[5.077,.501,3.204]],
      [[5.121,.596,3.017],[5.134,.594,3.245]]
    ];
    for(let i=0;i<2;i++){
      const p=(j,k)=>winglet[j][k].map((n,a)=>a?n:n*s);
      quad(p(i,0),p(i,1),p(i+1,1),p(i+1,0),i?vermilion:heat);
    }
    // Recessed inboard ribs, exposed between the outboard trim engines.
    for(let q=0;q<5;q++){
      const cx=s*(2.21+.082*q),cy=.164-q*.014,z=2.305+q*.022;
      crate(cx,cy,z,.067,.072,.413,heat);
      crate(cx,cy+.037,z,.033,.021,.301,q===1?gold:lead);
      crate(cx,cy+.028,z+.143,.072,.042,.036,nickel);
    }
    // Main drive nacelles, nested iris and heat shield.
    const center=s*1.508;
    loft(center,[
      [-2.582,.046,.133,.151],[-2.241,.038,.304,.274],[-2.172,.044,.346,.309],
      [-1.597,.072,.482,.423],[-.691,.093,.58,.494],[-.345,.11,.61,.538],
      [.395,.139,.651,.581],[.544,.143,.656,.588],[.65,.143,.661,.592],
      [1.511,.131,.68,.602],[1.774,.13,.687,.607],[1.847,.13,.68,.605],
      [2.317,.108,.669,.601],[2.55,.096,.638,.562],[2.685,.088,.614,.537]
    ],[heat,nickel,shell,armor,stripe,split(heat,ice,white),heat,lead,
      split(black,white,smoke),shell,stripe,shell,armor,dark],.33,.554);
    // Four reaction jets in the balancer cap.
    for(let q=0;q<4;q++){
      const cx=center+.067*(q<2?-1:1),cy=.046+.065*(q%2?-1:1);
      const a=ring(cx,cy,-2.572,.047,8),b=ring(cx,cy,-2.616,.042,8);
      connect(a,b,lead);cap(b,obsidian);
    }
    // Service hatches and two recessed banks of radiator fins.
    for(let i=0;i<9;i++){
      const z=.721+i*.091;
      crate(center,.742,z,.694,.012,.051,i%3===0?gray:lead,.1);
    }
    for(let i=0;i<7;i++)crate(center,.651+i*.009,-.299+i*.095,.632,.03,.032,lead);
    for(let j of [-1,1]){
      crate(center+j*.401,.733,1.057,.064,.048,.83,smoke);
      crate(center+j*.375,.711,2.064,.076,.047,.341,gray);
      crate(center+j*.343,.724,2.287,.083,.026,.081,vermilion);
    }
    crate(center,.71,2.082,.474,.062,.358,white);
    crate(center,.739,2.087,.298,.017,.16,heat);
    for(let i=-1;i<2;i++) crate(center+i*.073,.757,2.086,.028,.021,.114,gray);
    // Dorsal rudders, swept outward and back.
    const tail=[
      [1.909,.459,.048,2.355,.104],[2.09,.735,.46,2.438,.093],
      [2.209,.905,.719,2.501,.073],[2.739,1.628,1.794,2.763,.051],
      [2.816,1.732,1.954,2.805,.047],[2.864,1.795,2.042,2.839,.039],
      [2.923,1.873,2.168,2.899,.026]
    ];
    const rudder=tail.map(([x,y,a,b,w])=>{
      const point=(u,l)=>[s*(x+w*l),y-w*l*.705,a+(b-a)*u];
      return [point(0,.14),point(.102,1),point(.721,.854),point(.766,.752),point(.971,.419),
              point(1,0),point(.971,-.419),point(.766,-.752),point(.721,-.854),point(.102,-1)];
    });
    for(let i=1;i<rudder.length;i++){
      const skin=[null,heat,white,ice,heat,vermilion,vermilion][i],edge=i>=4?heat:gray;
      connect(rudder[i-1],rudder[i],[edge,skin,heat,i===3?smoke:skin,heat,heat,i===3?smoke:skin,heat,skin,edge]);
    }
    cap(rudder[rudder.length-1],lead);
    const mark=(u,v)=>{
      const p=lerp(lerp(rudder[3][9],rudder[3][8],u),lerp(rudder[2][9],rudder[2][8],u),v);
      p[0]-=.008*s;p[1]+=.011;return p;
    };
    const lt=s>0?.191:.909,rt=1.10-lt;
    decal(mark(lt,.072),mark(rt,.072),mark(rt,.622),mark(lt,.622),0);
    // Annular couplings with ribbed fuel lines, flange clamps and fasteners.
    const mech=(z,w,h)=>section(center,.089,z,w,h,.343,.461);
    connect(mech(2.558,.576,.506),mech(3.198,.557,.451),black);
    for(let j=0;j<=8;j++){
      const z=2.652+j*.057,h=j===0||j===7?.554:.504;
      connect(mech(z,.585,h),mech(z+.021,.584,h),j%3===0?nickel:lead,0);
    }
    for(let j=-3;j<=3;j++){
      const y=.089+.501-abs(j)**2*.015;
      const A=ring(center+j*.146,y,2.631,.043,8);
      const B=ring(center+j*.146,y,3.213,.036,8);
      connect(A,B,j%3?heat:gold);cap(B,heat);
    }
    const vent=(cx,cy,cz,w,h,secondary)=>{
      const plane=(t,k=0)=>section(cx,cy,cz+k,w*t,h*t,.267,.443);
      const thick=secondary?.57:1;
      connect(plane(1.07,-.55*thick),plane(1.086,-.476*thick),lead);
      connect(plane(1.086,-.476*thick),plane(1.092,-.359*thick),black);
      connect(plane(1.092,-.359*thick),plane(1.042,-.091*thick),heat);
      connect(plane(1.042,-.091*thick),plane(1),lead);
      connect(plane(1),plane(.928,.014),nickel);
      connect(plane(.928,.014),plane(.878,-.06),heat);
      connect(plane(.878,-.06),plane(.817,-.096),black);
      connect(plane(.817,-.096),plane(.79,-.108),arc,0);
      connect(plane(.79,-.108),plane(.669,-.122),azure,0);
      connect(plane(.669,-.122),plane(.636,-.156),heat);
      cap(plane(.636,-.156),arc);
      const C=plane(.465,-.125); cap(C,core);
      // Coils and the individual, overlapping petal plates.
      if(!secondary){
        for(let i=-4;i<=4;i++){
          crate(cx+i*.077,cy,cz-.092,.018,h*.822,.019,arc);
        }
        const A=plane(1.125,-.42),B=plane(1.082,-.067);
        const C=plane(1.021,.026),D=plane(.993,.027);
        for(let i=0;i<8;i++){
          const j=(i+1)%8, n=i%4===0?6:3;
          const pt=(R,t)=>lerp(R[i],R[j],t);
          for(let k=0;k<n;k++) {
            const a=(k+.04)/n,b=(k+.96)/n;
            quad(pt(A,a),pt(A,b),pt(B,b),pt(B,a),k%2?lead:gray,.0025);
            quad(pt(B,a),pt(B,b),pt(C,b),pt(C,a),k%2?heat:lead,.0025);
            quad(pt(C,a),pt(C,b),pt(D,b),pt(D,a),nickel,0);
          }
        }
      }
      jets.push([cx,cy,cz+.04,w,h]);
    };
    vent(center,.089,3.613,.604,.462,false);
    // Outboard trim thrust units and exposed plumbing.
    const aux=s*2.926;
    loft(aux,[[.045,.047,.086,.123],[.619,.038,.277,.209],[1.247,.042,.364,.264],
      [1.346,.045,.371,.274],[1.987,.059,.41,.303],[2.298,.047,.403,.295],
      [2.368,.044,.405,.295],[2.607,.04,.37,.277],[2.736,.029,.337,.252]],
      [gray,shell,heat,armor,white,stripe,heat,lead],.36,.431);
    for(let i=0;i<5;i++)crate(aux,.343+i*.006,1.572+i*.083,.322,.035,.048,heat);
    crate(aux+s*.252,.19,2.202,.094,.104,.651,lead);
    for(let i=0;i<3;i++)crate(aux,.319,2.428+i*.069,.37,.026,.039,nickel);
    vent(aux,.031,2.985,.357,.226,true);
    crate(2.314*s,.064,2.449,.174,.264,.274,black);
    crate(2.314*s,.087,2.607,.112,.041,.056,lamp);
    glints.push([2.314*s,.087,2.665,.163,lamp]);
  }
  // All solid components share an indexed PBR mesh. Triplanar grime is independent
  // of panel topology and uses mipmaps so fine wear doesn't crawl in the distance.
  const geom = new T.BufferGeometry();
  const attr=(g,key,arr,n)=>g.setAttribute(key,new T.Float32BufferAttribute(arr,n));
  attr(geom,'position',pos,3);
  attr(geom,'color',colors,3);
  attr(geom,'surface',mat,4);
  attr(geom,'panel',panels,4);
  geom.setIndex(idx);
  geom.computeVertexNormals();
  // Soften the transitions between adjacent armor facets. Hard edges remain
  // on the radiator blades and on the deep cuts around the nozzles.
  const vertNormals=geom.attributes.normal.array;
  const adjacent=new Map(),faceNormals=vertNormals.slice();
  for(let i=0;i<pos.length/3;i++){
    if(mat[4*i+3]===0)continue;
    const key=(Math.round(pos[i*3]*512)+4096)*67108864+
              (Math.round(pos[i*3+1]*512)+4096)*8192+(Math.round(pos[i*3+2]*512)+4096);
    if(!adjacent.has(key))adjacent.set(key,[]);
    adjacent.get(key).push(3*i);
  }
  for(const group of adjacent.values()){
    for(const i of group){
      let x=faceNormals[i],y=faceNormals[i+1],z=faceNormals[i+2],wx=0,wy=0,wz=0;
      for(const j of group){
        const d=x*faceNormals[j]+y*faceNormals[j+1]+z*faceNormals[j+2];
        if(d<.46)continue;
        wx+=faceNormals[j]*d;wy+=faceNormals[j+1]*d;wz+=faceNormals[j+2]*d;
      }
      const k=mat[4*i/3]<.24?2.6:.54;
      x+=k*wx;y+=k*wy;z+=k*wz;
      const n=Math.hypot(x,y,z)||1;
      vertNormals[i]=x/n;vertNormals[i+1]=y/n;vertNormals[i+2]=z/n;
    }
  }
  // One topographic pass on the CPU, then local horizon tests on the GPU.
  // This keeps the tiny crevices shaded as the ship banks, without imposing a
  // shadow-map pass, special light settings, or a scene-wide postprocess.
  const side=256, height=new Uint8Array(side*side);
  const grid=side/11;
  for(let i=0;i<idx.length;i+=3){
    const a=3*idx[i],b=3*idx[i+1],c=3*idx[i+2];
    const x0=pos[a]*grid+side/2-.5,y0=pos[a+2]*grid+side/2-.5,z0=pos[a+1];
    const x1=pos[b]*grid+side/2-.5,y1=pos[b+2]*grid+side/2-.5,z1=pos[b+1];
    const x2=pos[c]*grid+side/2-.5,y2=pos[c+2]*grid+side/2-.5,z2=pos[c+1];
    const det=(y1-y2)*(x0-x2)+(x2-x1)*(y0-y2);
    if(abs(det)<1e-5)continue;
    const r=1/det;
    const left=Math.ceil(Math.min(x0,x1,x2)),right=Math.floor(Math.max(x0,x1,x2));
    const bottom=Math.ceil(Math.min(y0,y1,y2)),top=Math.floor(Math.max(y0,y1,y2));
    for(let v=bottom;v<=top;v++)for(let u=left;u<=right;u++){
      const k=((y1-y2)*(u-x2)+(x2-x1)*(v-y2))*r;
      const l=((y2-y0)*(u-x2)+(x0-x2)*(v-y2))*r;
      if(k<0||l<0||k+l>1)continue;
      const h=Math.round((1+k*z0+l*z1+(1-k-l)*z2)*85);
      const j=v*side+u;
      if(h>height[j])height[j]=h;
    }
  }
  const relief=new T.DataTexture(height,side,side,T.RedFormat);
  relief.minFilter=relief.magFilter=T.LinearFilter;
  relief.needsUpdate=true;
  const grit=new Uint8Array(256*256*4);
  for(let i=0;i<grit.length;i+=4) {
    grit[i]=rng()*255;grit[i+1]=rng()*255;grit[i+2]=rng()*255;grit[i+3]=255;
  }
  const noise=new T.DataTexture(grit,256,256);
  noise.minFilter=T.LinearMipmapLinearFilter;noise.magFilter=T.LinearFilter;
  noise.wrapS=noise.wrapT=T.RepeatWrapping;
  noise.generateMipmaps=true;noise.needsUpdate=true;
  // A small repeatable engineering atlas. Red carries panel albedo,
  // green carries cavity and gloss, blue carries the inspection paint.
  const plates=document.createElement('canvas');
  plates.width=plates.height=768;
  const pen=plates.getContext('2d');
  pen.fillStyle='#efefef';pen.fillRect(0,0,768,768);
  const rect=(x,y,w,h,c)=>{pen.fillStyle=c;pen.fillRect(x,y,w,h)};
  const outline=(x,y,w,h,c,l=1)=>{pen.strokeStyle=c;pen.lineWidth=l;pen.strokeRect(x,y,w,h)};
  const rows=[0,207,332,582,768];
  for(let j=0;j<4;j++){
    const cols=j%2?[0,125,412,606,768]:[0,195,337,525,768];
    for(let i=0;i<4;i++){
      const x=cols[i],y=rows[j],w=cols[i+1]-x,h=rows[j+1]-y;
      const c=Math.floor(150+rng()*102);
      rect(x,y,w,h,'rgb('+c+','+c+','+c+')');
      outline(x+.8,y+.8,w-1.6,h-1.6,'#333333',1.5);
      outline(x+2.2,y+2.2,w-4.4,h-4.4,'#eeeeee',1);
      for(let m=0;m<2;m++)for(let n=0;n<2;n++){
        const a=x+9+m*(w-18),b=y+9+n*(h-18);
        rect(a-1.5,b-1.5,3,3,'#2c2c2c');rect(a-1.5,b+1.5,3,1,'#ffffff');
      }
      for(let k=0;k<h*.019;k++)rect(x+w-5,y+25+k*43,3,12,'#393939');
      if(rng()<.65){
        const a=x+12,b=y+h-62;
        rect(a,b,31,9,rng()>.57?'#ff5144':'#232323');
        for(let k=0;k<5;k++)rect(a,b+14+k*3,16+rng()*29,1.7,'#2d2d2d');
        rect(a,b+34,23,2.3,'#383838');
      }
      if(rng()<.33){
        const a=x+w-78,b=y+15;
        rect(a,b,56,38,'#2f2f2f');
        for(let k=0;k<7;k++)rect(a+2,b+2+5*k,52,2,'#ababab');
        outline(a-3,b-3,62,44,'#5b5b5b',1.8);
      }else if(rng()<.71){
        const a=x+15,b=y+15;
        outline(a,b,69,40,'#575757',2.1);outline(a+3,b+3,63,34,'#ececec');
        rect(a+34,b+33,14,3.7,'#222222');
      }
      for(let k=0;k<8;k++){
        const u=x+4+rng()*(w-8);rect(u,y+3,1+rng()*6,rng()*22,'rgba(18,17,15,.14)');
      }
    }
  }
  const technical=new T.CanvasTexture(plates);
  technical.wrapS=technical.wrapT=T.RepeatWrapping;technical.anisotropy=4;
  const power={value:.0}, overdrive={value:0}, clock={value:0};
  const hull = new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide});
  hull.onBeforeCompile = shader=>{
    shader.uniforms.shipNoise={value:noise};
    shader.uniforms.plateMap={value:technical};
    shader.uniforms.shipHeight={value:relief};
    shader.uniforms.power=power;
    shader.uniforms.overdrive=overdrive;
    const vars='varying vec4 vSurface; varying vec4 vBorder; varying vec3 vObject; varying vec3 vAxis; varying vec3 vLocalX; varying vec3 vLocalY;\n';
    shader.vertexShader=vars+'attribute vec4 surface; attribute vec4 panel;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n vSurface=surface;vBorder=panel;vObject=position;vAxis=abs(normal);vLocalX=normalize(modelViewMatrix[0].xyz);vLocalY=normalize(modelViewMatrix[1].xyz);'
    );
    shader.fragmentShader=vars+'uniform sampler2D shipNoise; uniform sampler2D plateMap; uniform sampler2D shipHeight; uniform float power; uniform float overdrive;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      vec3 p=vObject;
      vec3 axis=pow(vAxis,vec3(4.));
      axis/=max(dot(axis,vec3(1.)),.001);
      vec2 coord=axis.y*p.xz+axis.x*p.yz+axis.z*p.xy;
      vec3 speck=texture2D(shipNoise,coord*.657).rgb-.5;
      vec3 stains=texture2D(shipNoise,coord*vec2(.104,.021)).rgb-.5;
      vec3 dirt=texture2D(shipNoise,coord*vec2(.031,.059)).rgb-.5;
      float grain=speck.x*.32+stains.z*.135+dirt.z*.093;
      float skin=step(.006,vSurface.w);
      vec2 panelUV=vBorder.xy+vec2(fract(vColor.r*13.7),fract(29.1*vColor.g));
      vec3 detail=texture2D(plateMap,panelUV*vec2(.52,.44)).rgb;
      float plating=skin*(1.-smoothstep(.52,.81,vSurface.y));
      float cavity=1.-smoothstep(.04,.65,detail.g);
      float stencil=max(0.,detail.r-detail.g);
      float edge=min(min(vBorder.x,vBorder.y),min(vBorder.z,vBorder.w));
      float aliasW=clamp(length(fwidth(coord))*.56,.00025,.042);
      float w=vSurface.w;
      float gap=(1.-smoothstep(w*.29-aliasW,w*.72+aliasW,edge))*min(1.,1.7*w/aliasW);
      float bevel=max(0.,1.-abs(edge-w)*.92/(.61*w+aliasW))*min(1.,w/aliasW);
      float rust=1.-smoothstep(0.,w*3.+.001,edge);
      float occlusion=1.-.21*rust;
      float x=abs(p.x);
      // Contact darkening under the side nacelles, keel and rudder roots.
      float horizon=0.;
      if(p.y>-.15){
        vec2 uv0=.5+p.xz/11.;
        float avg=0.;
        for(int i=0;i<6;i++){
          float a=1.04719755*float(i);
          float ht=texture2D(shipHeight,uv0+.019*vec2(cos(a),sin(a))).r*3.-1.;
          avg+=smoothstep(.03,.298,ht-p.y);
        }
        occlusion*=1.-min(.72,avg*.173);
        #if NUM_DIR_LIGHTS>0
          vec3 key=directionalLights[0].direction;
          vec3 D=vec3(dot(vLocalX,key),dot(vLocalY,key),dot(cross(vLocalX,vLocalY),key));
          for(int i=0;i<10;i++){
            float dist=.072+.063*float(i)+.021*float(i*i);
            vec3 q=p+D*dist;
            float ht=texture2D(shipHeight,.5+q.xz/11.).r*3.-1.;
            horizon=max(horizon,smoothstep(.019,.083+dist*.148,ht-q.y));
          }
          horizon*=smoothstep(-.035,.27,D.y);
        #endif
      }
      float c1=length(vec2((x-1.5)*.88,p.y-.07));
      float c2=length(vec2((x-2.92)*.77,p.y));
      float touch=smoothstep(-2.5,-.2,p.z)*(1.-smoothstep(.49,.87,c1));
      touch=max(touch,smoothstep(.18,1.85,p.z)*(1.-smoothstep(.21,.43,c2)));
      occlusion*=1.-touch*.58*(1.-smoothstep(.12,.55,abs(p.y)));
      occlusion*=1.-.44*(1.-smoothstep(.0,.17,abs(x-.786)))*smoothstep(-1.6,.4,p.z)*(1.-smoothstep(.25,.55,p.y));
      diffuseColor.rgb*=mix(vec3(1.),detail*.86+.16,plating);
      diffuseColor.rgb+=vec3(.20,.027,.0)*stencil*plating;
      occlusion*=1.-.66*cavity*plating;
      diffuseColor.rgb*=max(.05,occlusion*(1.+grain)*(1.-.91*gap));
      diffuseColor.rgb+=bevel*vec3(.07,.069,.065)*max(0.,.94+2.3*speck.x);
      roughnessFactor=clamp(vSurface.x+stains.y*.095+speck.z*.19-bevel*.16,.146,.93);
      metalnessFactor=vSurface.y;
      roughnessFactor+=plating*(.063+cavity*.16);
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec2 slope=vec2(dFdx(edge),dFdy(edge))/max(aliasW,.001);
      float seamSlope=bevel*.162;
      vec2 etchSlope=vec2(dFdx(cavity),dFdy(cavity))*.102*plating;
      normal=normalize(normal+vec3(slope*seamSlope+etchSlope,.0));
      normal=normalize(normal+vec3(speck.rg*.041,0.));
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      #if NUM_DIR_LIGHTS>0
        float incidence=max(0.,dot(normal,directionalLights[0].direction));
        float sunWeight=incidence/(.18+incidence);
        outgoingLight*=1.-.93*horizon*sunWeight;
        outgoingLight*=mix(1.,occlusion,.24);
      #endif
      vec3 V=normalize(vViewPosition);
      vec3 reflected=inverseTransformDirection(reflect(-V,normal),viewMatrix);
      float facing=clamp(dot(V,normal),0.,1.);
      // Soft reflected light from the surrounding sky, disk and engine spill.
      float fresnel=pow(1.-facing,3.5);
      float diskLine=exp(-abs(reflected.y+.12)*9.);
      float cool=max(0.,reflected.y);
      vec3 env=vec3(.14,.202,.304)*(.24+cool)+vec3(.9,.53,.24)*diskLine;
      outgoingLight+=env*(.019+fresnel*.42+metalnessFactor*.118)*occlusion;
      outgoingLight+=fresnel*.067*vec3(1.,.68,.37)*max(0.,reflected.y);
      float aperture=length((vec3(x,p.yz)-vec3(1.508,.089,3.63))*vec3(1.1,1.36,3.2));
      float secondary=length((vec3(x,p.yz)-vec3(2.926,.03,2.984))*vec3(1.5,2.6,5.));
      float plasma=max(1.-smoothstep(.39,.99,aperture),1.-smoothstep(.36,.844,secondary));
      outgoingLight+=vec3(.003,.136,.324)*plasma*(.46+.4*power+.74*overdrive);
      if(vSurface.z>.0){
        float isJet=step(vColor.r,vColor.b)*step(.8,vColor.b)*step(vColor.r,.7);
        outgoingLight=vColor*vSurface.z*(1.+isJet*(power*.285+overdrive*.43));
      }
      #include <opaque_fragment>
    `);
  };
  const craft=new T.Mesh(geom,hull);
  craft.name='Ceramic hull and ablative armor';
  root.add(craft);
  // Registration and maintenance marks share an atlas.
  const atlas=document.createElement('canvas');atlas.width=1024;atlas.height=256;
  const ctx=atlas.getContext('2d');
  ctx.fillStyle='#171b24';
  ctx.font='900 165px Arial, sans-serif';ctx.fillText('07',32,184);
  ctx.fillRect(33,202,178,8);
  ctx.fillRect(33,42,73,6);
  ctx.fillStyle='#dd4216';ctx.fillRect(182,42,31,6);
  ctx.fillStyle='#202634';ctx.fillRect(269,31,181,11);
  for(let i=0;i<11;i++)ctx.fillRect(269+i*17,58,9,42+rng()*21);
  ctx.font='bold 41px Arial, sans-serif';ctx.fillText('CAUTION',270,176);
  for(let i=0;i<5;i++)ctx.fillRect(269,191+i*7,128+rng()*84,4);
  ctx.fillStyle='#2d3137';
  for(let i=0;i<2;i++)ctx.fillRect(534+i*36,0,21,256);
  ctx.fillRect(689,82,52,6);ctx.fillRect(707,58,14,56);
  const detail=new T.BufferGeometry();
  attr(detail,'position',decalPos,3);attr(detail,'uv',decalUV,2);
  const decalTex=new T.CanvasTexture(atlas);
  decalTex.colorSpace=T.SRGBColorSpace;decalTex.anisotropy=4;
  root.add(new T.Mesh(detail,new T.MeshBasicMaterial({
    map:decalTex,side:T.DoubleSide,depthWrite:false,transparent:true,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,forceSinglePass:true
  })));
  // Volumetric exhaust: one mesh with softly tapered, additive cross sections.
  const exhaust=new T.BufferGeometry();
  const jetPos=[],jetUV=[],jetScale=[],jetIdx=[];
  const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
  const count=38;
  for(const [x,y,z,w,h] of jets) {
    for(let i=0;i<count;i++) {
      const o=jetPos.length/3, t=(i+.3)/count;
      for(const [u,v] of corners){
        jetPos.push(x,y,z);jetUV.push(u,v,t);
        jetScale.push(w,h);
      }
      jetIdx.push(o,o+1,o+2,o,o+2,o+3);
    }
  }
  attr(exhaust,'position',jetPos,3);attr(exhaust,'tunnel',jetUV,3);attr(exhaust,'jet',jetScale,2);
  exhaust.setIndex(jetIdx);
  const flame=new T.Mesh(exhaust,new T.ShaderMaterial({
    uniforms:{power,overdrive,clock},
    vertexShader:`
      attribute vec3 tunnel;
      attribute vec2 jet;
      varying vec3 vTunnel;
      uniform float power,overdrive,clock;
      void main(){
        float t=tunnel.z;
        float w=(.97-.43*t+.104*sin(21.*t+clock*4.))*(1.15+overdrive*.43);
        float l=.66+power*2.4+overdrive*6.;
        vTunnel=tunnel;
        vec4 pt=modelViewMatrix*vec4(position+vec3(0.,0.,jet.x*t*l),1.);
        pt.xy+=tunnel.xy*jet*w;
        gl_Position=projectionMatrix*pt;
      }
    `,
    fragmentShader:`
      varying vec3 vTunnel;
      uniform float power, overdrive, clock;
      void main(){
        vec2 xy=vTunnel.xy;
        float t=vTunnel.z;
        float r=dot(xy,xy);
        float profile=exp(-r*5.)+.21*exp(-r*11.);
        float ripple=.835+.16*sin((t-clock*.61)*49.);
        float fade=profile*ripple*pow(1.-t,1.85);
        vec3 c=mix(vec3(.005,.13,.54),vec3(.07,.41,.73),exp(-r*8.));
        gl_FragColor=vec4(c,fade*(.072+.091*power+.114*overdrive));
      }
    `,
    side:T.DoubleSide,forceSinglePass:true,transparent:true,blending:T.AdditiveBlending,depthWrite:false
  }));
  flame.frustumCulled=false;
  flame.renderOrder=2;
  root.add(flame);
  // Lens ghosts are batched separately so they always face the camera.
  const coronas=new T.BufferGeometry(),cp=[],cc=[],uv=[],ci=[];
  for(const [x,y,z,w,c] of [...glints,...jets]) {
    const isJet=typeof c==='number', radius=isJet?w*3.1:w;
    const C=isJet?[.045,.42,1]:c[0].toArray();
    const o=cp.length/3;
    for(const [u,v] of corners){
      cp.push(x,y,z);uv.push(u,v,radius,isJet?1:0);
      cc.push(...C);
    }
    ci.push(o,o+1,o+2,o,o+2,o+3);
  }
  attr(coronas,'position',cp,3);attr(coronas,'flareAtlas',uv,4);attr(coronas,'tint',cc,3);
  coronas.setIndex(ci);
  const flare=new T.Mesh(coronas,new T.ShaderMaterial({
    uniforms:{power,overdrive,clock},depthWrite:false,blending:T.AdditiveBlending,transparent:true,
    vertexShader:`
      attribute vec4 flareAtlas;
      attribute vec3 tint;
      varying vec4 vPatch;
      varying vec3 vTint;
      uniform float overdrive;
      void main(){
        vPatch=flareAtlas;
        float rear=smoothstep(-.25,.52,modelViewMatrix[2].z/length(modelViewMatrix[2].xyz));
        vTint=tint*mix(1.,rear,flareAtlas.w);
        vec4 pt=modelViewMatrix*vec4(position,1.);
        pt.xy+=flareAtlas.xy*flareAtlas.z*(1.+flareAtlas.w*overdrive*.32);
        gl_Position=projectionMatrix*pt;
      }
    `,
    fragmentShader:`
      varying vec4 vPatch;
      varying vec3 vTint;
      uniform float power,overdrive,clock;
      void main(){
        float d=length(vPatch.xy);
        float glare=exp(-d*5.)*(1.-smoothstep(.6,1.,d));
        float streak=exp(-abs(vPatch.y)*85.-abs(vPatch.x)*2.7);
        float pulse=1.+pow(max(0.,cos(3.7*clock)),18.)*2.;
        float glow=mix(pulse,.543+.31*power+.52*overdrive,vPatch.w);
        gl_FragColor=vec4(vTint,glow*(glare+.27*streak));
      }
    `
  }));
  flare.renderOrder=3;
  root.add(flare);
  return {root,update(t,thrust,boost){
    clock.value=t;
    power.value=thrust;
    overdrive.value=boost;
  }};
}
