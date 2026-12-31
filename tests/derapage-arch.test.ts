import type Phaser from 'phaser';
import { afterEach, expect, test, vi } from 'vitest';
import type { Batch } from '../src/games/derapage/street-view';
import { StreetPass } from '../src/games/derapage/street-gl';
import { ARCH_FACING, ARCH_TURN, TourView, facingPost } from '../src/games/derapage/tour-view';

afterEach(()=>{ vi.restoreAllMocks(); });

const at=(z:number)=>3+100/(1+z);
const quad=(z:number,extra:Partial<Batch>={}):Batch=>({page:'decor',vertices:Array<number>(16).fill(0),indices:[0,1,2,0,1,2,3,0],depth:at(z),...extra});

function painting() {
    // As Phaser's Frame does it: v0 = 1 - y / height, so the top is the larger one.
    const image={x:100,y:200,displayOriginX:10,displayOriginY:40,scaleX:.5,scaleY:.5,displayWidth:10,displayHeight:20,
        flipX:true,tintTopLeft:0xffffff,alpha:.8,visible:true,depth:170,frame:{u0:.1,v0:1-.25,u1:.3,v1:1-.5},
        setVisible(v:boolean) { image.visible=v; return image; },setDepth(d:number) { image.depth=d; return image; }};
    return {image,sprite:image as unknown as Phaser.GameObjects.Image};
}
function view() {
    const chain:Record<string,unknown>={};
    for(const name of ['setSize','setOrigin','setDepth','setVisible','setTexture','setAlpha','destroy']) chain[name]=()=>chain;
    const scene={add:{extern:()=>chain,mesh2d:()=>chain}} as unknown as Phaser.Scene;
    return new TourView(scene);
}

test('a tree beyond an arch is painted behind its posts, at its own place in the street',()=>{
    const added:Batch[]=[];
    vi.spyOn(StreetPass.prototype,'add').mockImplementation(batch=>{ added.push(batch); });
    const tour=view();
    tour.draw([quad(12,{arch:true,edgeDepths:[12,12]})]);
    const far=painting();
    tour.settle(far.sprite,'arbres',30);
    expect(far.image.visible).toBe(false);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({page:'arbres',depth:at(30),alpha:.8,light:1});
    // The drawing keeps its exact place, size and mirror.
    expect(added[0]?.vertices).toEqual([95,180,.3,.25,95,200,.3,.5,105,180,.1,.25,105,200,.1,.5]);
    const near=painting();
    tour.settle(near.sprite,'arbres',8);
    expect(near.image).toMatchObject({visible:true,depth:170});
    expect(added).toHaveLength(1);
});

test('without a street, the tree takes its layer below the arch; without an arch, nothing moves',()=>{
    const tour=view(),tree=painting();
    tour.draw([quad(12,{arch:true})]);
    tour.settle(tree.sprite,'arbres',30);
    expect(tree.image).toMatchObject({visible:true,depth:at(30)});
    expect(tree.image.depth).toBeLessThan(at(12));
    tour.draw([quad(12)]);
    const free=painting();
    tour.settle(free.sprite,'arbres',30);
    expect(free.image).toMatchObject({visible:true,depth:170});
});

test('an arch faces the lens, its feet still on the edges of the road',()=>{
    for(const road of [-2,-.4,0,1,2.5]) for(const lean of [-.5,-.3,0,.3,.5]) {
        const origin={x:12,y:-7},half=9,along={x:Math.cos(road),y:Math.sin(road)};
        const camera=road+lean,post=facingPost(origin,{x:origin.x-along.y*half,y:origin.y+along.x*half},camera);
        const dx=post.x-origin.x,dy=post.y-origin.y;
        // Under five degrees of slant are left, enough to cross a neighbour gradually.
        const slant=Math.atan2(dx*Math.cos(camera)+dy*Math.sin(camera),dy*Math.cos(camera)-dx*Math.sin(camera));
        expect(Math.abs(slant)).toBeCloseTo(Math.abs(lean)*(1-ARCH_FACING));
        // Same distance from the middle of the road, on the same side.
        expect(-dx*along.y+dy*along.x).toBeCloseTo(half);
    }
    // Seen from a tight bend, a foot never slides past this along the edge.
    for(const lean of [-1.4,-.8,.8,1.4]) {
        const post=facingPost({x:0,y:0},{x:0,y:9},lean);
        expect(post.y).toBeCloseTo(9);
        expect(Math.abs(post.x)).toBeCloseTo(9*Math.tan(ARCH_TURN));
    }
});
