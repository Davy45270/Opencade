import { required } from '../../engines/derapage/access';
import type { Tour } from './places';

export const blocks:Pick<Tour,'plans'|'gables'|'lots'|'facades'>={
    facades:[
        'maison01','maison02','maison03','maison04','maison05','maison06','maison07','maison08',
        'maison09','maison10','maison11','maison12','maison13','maison14','maison15','maison16',
        'cuisines','halles','enceinte','docks','cale','tribord','depot',
        'palmeraie','duo','dattier','eventail','yuccas','oasis','verger','cypres','ombreVerte',
        'cierges','orgues','figuier','coque','filets','grue','alizes','manche','vent','paillote',
    ],
    plans:{
        maison03:[213,270,0,0],maison13:[270,266,0,0],cuisines:[270,50,0,0],
        maison02:[270,181,0,0],maison01:[270,209,0,0],maison04:[270,186,0,0],
        maison14:[241,150,0,0],maison05:[241,182,0,0],maison07:[241,181,0,0],
        halles:[241,38,0,0],maison06:[241,188,0,0],maison08:[241,208,0,0],
        maison10:[220,145,0,0],maison09:[220,177,0,0],maison11:[220,165,0,0],
        enceinte:[220,34,0,0],maison12:[220,189,0,0],maison15:[220,174,0,0],
        maison16:[220,170,0,0],docks:[263,128,0,0],cale:[263,260,0,0],
        depot:[263,122,0,0],tribord:[263,259,0,0],
    },
    gables:{
        maison03:['retour03',169,270],maison13:['retour13',175,270],cuisines:['flanc0',131,270],
        maison02:['retour02',167,270],maison01:['retour01',165,270],maison04:['retour04',173,270],
        maison14:['retour14',156,241],maison05:['retour05',157,241],maison07:['retour07',156,241],
        halles:['flanc1',109,241],maison06:['retour06',155,241],maison08:['retour08',159,241],
        maison10:['retour10',141,220],maison09:['retour09',141,220],maison11:['retour11',143,220],
        enceinte:['flanc2',101,220],maison12:['retour12',146,220],maison15:['retour15',142,220],
        maison16:['retour16',143,220],docks:['flanc5',119,263],cale:['flanc3',129,263],
        depot:['flanc6',120,263],tribord:['flanc4',120,263],
    },
    lots:{
        1.5:[39,18,8,55],7.5:[12,0,12,40],8.2:[39,0,4,40],
        10.5:[18,0,9.1,40],74:[15,0,9.7,40],83:[18,0,7.4,40],
        91:[26,0,12.5,40],41.5:[12,40,7,55],3.5:[12,0,15.4,40],
        9.5:[12,0,11.4,40],86.8:[28,0,10.8,40],18.5:[38,0,2.5,40],
        13:[24,0,8.5,40],16:[12,0,12,40],22.5:[12,0,10.8,40],
        22.9:[36,0,3.4,40],2.6:[39,18,10,55],89.5:[22,0,12,40],
        31.7:[39,0,4,40],15:[12,0,11.4,40],21:[12,0,10.8,40],
        1.2:[30,16,12,40],95:[17,-6,8.7,55],6:[18,0,10,40],
        25:[12,0,9.1,40],27.5:[12,0,11.4,40],34:[35,2,8,55],
        34.8:[36,0,3.4,40],38:[12,0,6.3,40],78:[19,0,10.8,40],
        46:[43,30,6,55],5.7:[17,-4,9,40],11.6:[14,-2,10,40],
        19.8:[19,0,10,40],55.8:[16,0,11,40],92.5:[32,0,4.2,40],
        28:[15,4,4.8,40],36:[12,4,11.4,40],60.2:[12,0,8.5,40],
        71:[12,0,11.4,40],30:[18,0,9.1,40],63.2:[17,0,13,40],
        80:[15,0,13,40],88:[16,0,11,40],65.5:[12,0,8.5,40],
        71.01:[12,0,9.7,40],
    },
};

// The waterfront looks back onto the town. Reuse the far elevations on
// opposite sides of the lap, keeping each on its original texture page.
export function backStreets(tour:Tour) {
    const [terraces,market,arches,garden,yard,beach]=tour.places;
    required(terraces).left.push([74,'maison04',2.5,2],[83,'maison01',3,2],[91,'maison13',3,2]);
    required(terraces).right.push([86.8,'maison02',2.5,2]);
    required(market).left.push([2.6,'maison08',4,2],[89.5,'maison06',3,2]);
    required(market).right.push([1.2,'maison05',4,2],[95,'maison07',3,2]);
    required(arches).left.push([78,'maison15',3,2],[46,'maison16',3,2]);
    required(yard).left.push([30,'depot',3,2]);
    required(beach).left.push([75.9,'baigneursD',1.8,.85]);

    // Windbreaks beyond the footpath. The tall trees stand farther back
    // than the pots and shrubs, leaving the stalls in sight at street level.
    const palms=required(arches);
    const grove=required(garden);
    const front=required(beach);
    const stalls=required(market);
    palms.left.push([5.7,'maison09',3,2],[11.6,'maison11',3,2],[19.8,'maison12',3,2],
        [55.8,'maison10',3,2],[92.5,'enceinte',3,2]);
    stalls.right.push([6,'maison14',3,2]);
    required(terraces).left.push([41.5,'maison03',3,2]);
    required(terraces).right.push([18.5,'cuisines',4,2]);
    stalls.left.push([31.7,'halles',4,2]);
    required(yard).left.push([63.2,'tribord',3,2],[80,'cale',3,2],[88,'docks',3,2]);


    palms.left.push([1.68,'eventail',2.92,2.28],[9.2,'yuccas',3.3,3],[54,'buisson',2.45,2],
        [60.1,'dattier',3,2.1],[70,'eventail',3,2.2],[78.9,'duo',3,2.3],[91.9,'dattier',3,2.25]);
    palms.right.push([4.75,'dattier',3.2,2.45],[89,'eventail',2.9,1.92]);
    grove.left.push([4.1,'figuier',2.8,2.32],[11.2,'agave',2.5,1.75],[18.7,'cypres',3.75,2],
        [24,'doigts',2.1,1.5],[29,'ombreVerte',3.1,3.2],
        [68,'agave',2,1.6],[74.2,'verger',3.3,3.5],[81.9,'ombreVerte',3,3],[88.9,'doigts',2.13,1.7]);
    grove.right.push([83.9,'doigts',2.1,1.7]);
    front.left.push([14.9,'alizes',3,3.1],[34.9,'paillote',3,2.3],[47.28,'alizes',4.55,3.3]);
    stalls.left.push([42.2,'palmeraie',3.6,3.7],[76.9,'palmeraie',3.3,3.15]);

    // Fill the longer outside bends in three planes: palms behind the
    // stalls, low displays along the walk, then distant crowns and sails.
    const homes=required(terraces),boats=required(yard);
    homes.left.push([1.93,'tapis',2.47,1.63]);
    stalls.left.push([50.72,'palmeraie',3.05,3.65],[95.72,'palmeraie',3.05,3.91]);
    palms.left.push([75.72,'yuccas',3.05,3.91],[22.72,'eventail',3.05,3.65],[61.72,'duo',3.05,3.39]);
    grove.left.push([6.72,'orgues',3.05,3.65],[30.72,'cierges',3.05,3.65],
        [84.72,'cypres',3.05,3.13],[87.72,'cierges',3.05,3.91],[2.25,'ombreVerte',4.35,3.39],
        [25.72,'figuier',3.05,3.39],[79.72,'figuier',3.05,3.91],[82.72,'oasis',3.05,3.65],
        [74.72,'ombreVerte',3.05,3.65],[89.72,'verger',3.05,3.39]);
    boats.left.push([83.72,'filets',3.05,3.91]);
    front.left.push([26.72,'alizes',3.05,3.65]);

    homes.left.push([24.35,'poteries',2,1.43],[32.35,'tajines',2,1.43],[51.35,'tapis',2,1.43],[46.65,'poteries',2,1.43]);
    stalls.left.push([34.35,'parasol',2,1.43]);
    palms.left.push([49.35,'arc',2,1.43],[52.35,'jarres',2,1.43],[82.35,'yuccas',2,1.43]);
    grove.left.push([73.35,'figuier',2,1.43],[79.35,'orgues',2,1.43],[77.35,'cierges',2,1.43]);
    boats.left.push([78.35,'coque',2,1.43],[84.35,'corde',2,1.43],[93.35,'casiers',2,1.43],
        [94.35,'coque',2,1.43],[92.35,'filets',2,1.43]);
    front.left.push([57.35,'siege',2,1.43],[60.35,'alizes',2,1.43],[64.35,'barque',2,1.43],
        [76.35,'manche',2,1.43],[59.35,'paillote',2,1.43]);

    homes.left.push([33.95,'tapis',4.9,3.7]);
    stalls.left.push([87.95,'palmeraie',4.9,4.22]);
    palms.left.push([84.95,'duo',4.9,3.44],[94.95,'yuccas',4.9,3.96]);
    grove.left.push([76.95,'cypres',4.9,3.44],[91.95,'figuier',4.9,4.22]);
    front.left.push([90.95,'vent',4.9,3.96],[93.95,'paillote',4.9,3.7]);
}
