import { afterEach, expect, test, vi } from 'vitest';
import { ids } from '../src/characters/model';
import { drawPodium } from '../src/games/derapage/result-panel';

afterEach(()=>{ vi.unstubAllGlobals(); });

test.each([[488,512],[192,224]])('a %i×%i painted kart keeps its proportions on the podium',(width,height)=>{
    class Canvas { width=width;height=height; }
    vi.stubGlobal('HTMLImageElement',class { naturalWidth=0; });
    vi.stubGlobal('HTMLCanvasElement',Canvas);
    const drawImage=vi.fn();
    const gradient={addColorStop:vi.fn()};
    const context=new Proxy<Record<string|symbol,unknown>>({drawImage},{
        get:(target,key)=>key in target ? target[key] : ()=>gradient,
    }) as unknown as CanvasRenderingContext2D;
    const drivers=ids.slice(0,5);
    const result={ranking:[0,1,2,3,4],order:[0,1,2,3,4],drivers} as unknown as Parameters<typeof drawPodium>[1];
    drawPodium(context,result,()=>new Canvas() as HTMLCanvasElement);
    expect(drawImage).toHaveBeenCalledTimes(3);
    for(const call of drawImage.mock.calls) expect(Number(call[3])/Number(call[4])).toBeCloseTo(width/height,6);
});
