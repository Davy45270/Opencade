import type { Kit } from './meadow-atlas';

// Pixel bounds [left, right) and frame width of the bottom 7% at alpha >= 128.
// Compact kit objects use the same contact width across environments.
type Bounds=readonly [number,number,number];
export const bases:Record<Kit,Record<string,Bounds>>={
    'anneaux':{topiaire:[32,123,156],manche:[3,82,254],sono:[30,143,174],pneus:[12,139,154],rocher:[25,213,239],buisson:[77,192,278],foin:[20,228,246],},
    'automne':{bouleau:[77,141,222],erable:[84,219,306],pic:[3,90,112],glands:[36,140,178],rondins:[9,236,246],rocher:[7,186,189],buisson:[116,206,278],foin:[9,226,246],},
    'bambou':{lanternes:[3,61,109],carpe:[3,59,194],fontaine:[31,135,178],rocher:[16,219,239],buisson:[49,234,278],foin:[44,184,246],},
    'campagne':{peuplier:[44,83,125],pommier:[104,191,297],pompe:[15,142,168],charrette:[29,158,178],buisson:[71,215,278],foin:[18,225,246],},
    'lot1':{cypres:[28,71,103],cerisier:[88,203,306],tournesols:[51,127,209],saule:[63,179,251],panier:[25,137,178],buisson:[8,272,290],rocher:[10,229,240],foin:[7,219,230],},
    'neige':{sapin:[85,165,247],pylone:[59,182,238],bonhomme:[40,167,209],luge:[13,172,178],rocher:[100,215,318],buisson:[60,215,278],foin:[4,237,246],},
    'relief':{epicea:[35,122,161],buches:[13,155,178],buisson:[46,251,278],foin:[28,218,246],},
    'terre':{cactus:[79,137,237],reservoir:[3,142,146],wagonnet:[34,139,178],rocher:[4,315,318],foin:[19,222,246],buisson:[65,217,278],},
    'ville-jour':{reverbere:[55,127,180],palmier:[69,155,240],horloge:[27,77,104],buisson:[28,180,274],foin:[5,203,246],},
    'ville-nuit':{globes:[65,156,222],spirale:[32,93,123],croissant:[12,71,85],buisson:[49,185,225],foin:[5,223,246],},
    'volcan':{palmier:[92,157,306],rocher:[31,272,318],buisson:[58,215,278],foin:[35,210,246],},
};
export const treeBases={bambou:[0,94,94],cerisier:[8,129,135],erable:[6,126,136],feuillu:[25,130,156],palmier:[10,140,149],pommier:[14,132,144],sapin:[9,121,128],} as const;

// Lowest tenth at alpha >= 90. The two mountain sets are cropped separately.
const tourFeet:Record<string,Bounds>={
    buisson:[5,168,174],rocher:[4,141,144],foin:[3,136,138],...treeBases,
    'lieu1/bac':[11,93,123],'lieu4/bobines':[21,116,123],'lieu5/bottes':[2,105,109],
    bacFleurs:[22,140,162],
    'clairiere/bacFleurs':[32,135,162],
    'brumes/bacFleurs':[19,144,162],
    tonneauSpi:[11,152,162],
    bacBuis:[23,100,125],
    tonneauPort:[13,142,157],
    soucheBocage:[4,157,162],
    soucheMontagne:[3,133,134],'lieu3/cuivre':[7,97,98],'lieu4/auge':[5,96,105],'lieu5/hotte':[2,77,77],
    'obstacles/tonneauVigne':[20,107,121],'lieu3/panier':[9,99,100],'lieu4/foin':[4,96,105],'lieu5/pommes':[1,92,114],
    soucheMarais:[11,122,134],soucheCol:[11,120,134],bornePort:[8,133,142],borneOr:[1,80,81],soucheFleurie:[10,122,134],soucheAlpine:[0,139,139],buisObstacle:[0,135,135],gresRouge:[0,162,162],bloc:[1,161,162],tonneau:[9,129,139],souche:[3,159,162],roche:[12,146,157],pot:[79,373,468],casiers:[0,214,218],borne:[0,224,226],futs:[0,231,231],
    'lieu1/tonneaux':[2,153,175],'lieu2/sapin':[27,146,172],'lieu3/luge':[48,98,201],'obstacles/luge':[187,398,804],
    'obstacles/cerisier':[8,182,190],'obstacles/feuillu':[38,216,259],'obstacles/buisson':[7,185,191],
    'obstacles/rocher':[6,157,159],'obstacles/foin':[6,168,174],
    'obstacles/sapin':[82,352,434],'obstacles/tonneaux':[9,456,506],
    'lieu4/tonneaux':[2,161,184],'lieu5/sapin':[25,134,158],'lieu6/luge':[48,97,197],
};
export function tourFoot(page:string,name:string,radius:number,mirror=false) {
    const bounds=tourFeet[page+'/'+name] ?? tourFeet[name];
    if(!bounds) throw new Error(name);
    const [left,right,w]=bounds,centre=(left+right)/(2*w);
    // Leave room for foliage and long runners beside the driver on wide screens.
    const diameter=2*radius*(name==='luge' || name==='pot' ? .91 : 1);
    return {width:diameter*w/(right-left),origin:mirror ? 1-centre : centre};
}
