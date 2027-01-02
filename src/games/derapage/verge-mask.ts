// The street pass shares the ground pass's distance field and lens. A
// billboard's foot can be clear while its leaves reach across a hairpin.
export const groundKey='derapage-ground-field';
export const groundViews=new WeakMap<object,Record<string,number|number[]>>();
export const vergeMask=`
uniform highp sampler2D uField;
uniform vec4 uCamera,uView,uLens,uBox,uRotation;
uniform vec2 resolution;
bool onTrack(){
    vec2 screen=gl_FragCoord.xy/resolution;
    float dy=640.*(1.-screen.y)-uView.z;
    if(dy<1.) return false;
    float depth=uView.w/dy;
    float side=(screen.x*uView.y+uView.x-180.)*depth/uLens.x;
    vec2 w=uCamera.xy+mat2(uRotation)*vec2(depth-uLens.y,side);
    vec2 field=texture2D(uField,(w-uBox.xy)*uBox.z).rg;
    float footprint=depth*max(1./uLens.x,depth/uView.w)/uLens.z;
    // At a distance a pixel can span the full fine distance channel.
    float d=field.g<.99 ? 8.*field.g-5.5 : 80.*field.r-40.;
    return d<=1.5+min(3.,3.3*footprint);
}`;
