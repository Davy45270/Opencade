import { cascade } from '../src/games/derapage/jardin-view';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Engine } from '../src/engines/derapage/engine';
import { required } from '../src/engines/derapage/access';
import type { Atlas } from '../src/games/derapage/meadow-atlas';
import { tours, station } from '../src/games/derapage/places';
import { balloons } from '../src/games/derapage/spis-view';
import { sailing } from '../src/games/derapage/regate-view';
import { billboards, tourBatches } from '../src/games/derapage/tour-view';
import { tourCamera } from '../src/games/derapage/view3d';

test.each([12,13,5,15])('course %i brings distant silhouettes into view below 24 pixels',level=>{
    const track=new Engine(level,28).track,tour=required(tours[level]);
    const pages=new Map(['piste',...tour.places.map(place=>place.page)].map(page=>
        [page,JSON.parse(readFileSync('public/derapage/'+tour.folder+'/'+page+'.json','utf8')) as Atlas]));
    const along=station(track,37);
    for(const cols of [390,844]) {
        const rows=1234-cols,width=cols*640/rows,portrait=cols===390;
        tourCamera(width,tour.camera);
        const checked=new Set<string>();
        for(const place of tour.places) {
            const atlas=required(pages.get(place.page)),{w,h}=atlas.meta.size;
            for(const item of billboards(track,tour,place,atlas,portrait)) {
                const {pose,f}=item;
                const sail=tour.folder==='spis' ? balloons(track,pose,0,portrait,along) :
                    tour.folder==='regate' ? sailing(track,pose,0,portrait,along) : undefined;
                if(!sail && !tour.landmarks?.includes(pose)) continue;
                const subject=pose==='escalier' ? cascade(track,along,portrait) : sail ?? item.world;
                for(let d=181;d>=90;d--) {
                    const camera={x:subject.x-d,y:subject.y,angle:0};
                    const batch=tourBatches(track,tour,pages,camera,along,width,0,false,rows*3/640).find(b=>{
                        if(b.page!==place.page || !b.indices.length) return false;
                        const x=required(b.vertices[2])*w,y=required(b.vertices[3])*h;
                        return x>=f.x && y>=f.y && x<f.x+f.w && y<f.y+f.h;
                    });
                    if(!batch) continue;
                    const ys=batch.vertices.filter((_,k)=>k%4===1);
                    expect(batch.alpha ?? 1).toBe(1);
                    expect((Math.max(...ys)-Math.min(...ys))*rows/640,pose).toBeLessThanOrEqual(24);
                    checked.add(pose);
                    break;
                }
            }
        }
        expect(checked.size).toBe(tour.folder==='jardin' || tour.folder==='tesselles' ? 6 : 15);
    }
},60000);
