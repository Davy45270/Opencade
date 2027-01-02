// Replay the Phaser ground and the projected background triangles in display order.
#include "derapage-egl.h"
#include <string.h>
#ifdef VINEYARD
#include <webp/decode.h>
static unsigned char *painting(const char *key,int *w,int *h){
    char path[128];
    snprintf(path,sizeof path,"public/derapage/clairiere/%s.webp",key);
    FILE *f=fopen(path,"rb");
    if(!f) exit(18);
    fseek(f,0,SEEK_END);
    size_t size=ftell(f);
    rewind(f);
    unsigned char *data=malloc(size);
    if(fread(data,1,size,f)!=size) exit(19);
    fclose(f);
    unsigned char *rgba=WebPDecodeRGBA(data,size,w,h);
    free(data);
    if(!rgba) exit(20);
    return rgba;
}
#endif

static void linkProgram(const char *vertex,const char *fragment) {
    program=glCreateProgram();
    attach(GL_VERTEX_SHADER,vertex);
    attach(GL_FRAGMENT_SHADER,fragment);
    glBindAttribLocation(program,0,"p");
    glBindAttribLocation(program,1,"z");
    glLinkProgram(program);
    GLint ok;
    glGetProgramiv(program,GL_LINK_STATUS,&ok);
    if(!ok) exit(7);
    glUseProgram(program);
}
static void texture(int unit,int size) {
    size_t bytes=4*size*size;
    unsigned char *data=malloc(bytes);
    if(fread(data,1,bytes,stdin)!=bytes) exit(8);
    glActiveTexture(GL_TEXTURE0+unit);
    glBindTexture(GL_TEXTURE_2D,1+unit);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_S,GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE);
    glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,size,size,0,GL_RGBA,GL_UNSIGNED_BYTE,data);
    free(data);
}
int main(int argc,char **argv) {
    int clipped=argc==6,vineyard=clipped && !strcmp(argv[5],"vines");
    int shore=(clipped && strcmp(argv[5],"road")) || (argc==5 && !strcmp(argv[4],"shore"));
    int sharp=argc==5 && !shore;
    if(!sharp && !shore && !clipped && argc!=4) return 1;
    int w=atoi(argv[1]),h=atoi(argv[2]),status=start(w,h);
    if(status) return status;
    char fragment[65536]={0};
    FILE *source=fopen(argv[3],"r");
    if(!source || !fread(fragment,1,sizeof fragment-1,source)) return 6;
    fclose(source);
    char walls[32768]={0};
    if(sharp || clipped) {
        source=fopen(argv[4],"r");
        if(!source || !fread(walls,1,sizeof walls-1,source)) return 14;
        fclose(source);
    }
    linkProgram("attribute vec4 p;attribute float z;varying vec2 uv;"
        "void main(){uv=p.zw;gl_Position=z==0.?vec4(p.xy,0.,1.):vec4(p.xy*z,z-4.,z);}",
        sharp || clipped ? walls : "precision highp float; varying vec2 uv; uniform vec4 ink; uniform sampler2D mask;"
        "void main(){if(texture2D(mask,uv).a<.5)discard;gl_FragColor=ink;}");
    GLuint mesh=program;
    linkProgram("attribute vec2 p; uniform float uTop; varying vec2 outTexCoord;"
        "void main(){outTexCoord=p;gl_Position=vec4(2.*p.x-1.,p.y*(2.-uTop/320.)-1.,0.,1.);}",fragment);
    texture(0,1024);
    texture(5,256);
    texture(1,16);
    int pages=getchar();
#ifdef VINEYARD
    if(vineyard){
        int x,y;
        unsigned char *data=painting("piste",&x,&y);
        unsigned char *flip=malloc(x*y*4);
        for(int j=0;j<y;j++) memcpy(flip+4*x*j,data+4*x*(y-1-j),4*x);
        glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,x,y,0,GL_RGBA,GL_UNSIGNED_BYTE,flip);
        free(flip);
        WebPFree(data);
    }
#endif
    glActiveTexture(GL_TEXTURE2);
    for(int id=0;id<=pages;id++) {
        unsigned char header[4]={1,0,1,0};
        if(id && fread(header,1,4,stdin)!=4) return 12;
        int x=header[0]+256*header[1],y=header[2]+256*header[3];
        unsigned char *mask=malloc(x*y);
        mask[0]=255;
        if(id && fread(mask,1,x*y,stdin)!=(size_t)x*y) return 13;
        glBindTexture(GL_TEXTURE_2D,20+id);
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_NEAREST);
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,GL_NEAREST);
        glPixelStorei(GL_UNPACK_ALIGNMENT,1);
        glTexImage2D(GL_TEXTURE_2D,0,GL_ALPHA,x,y,0,GL_ALPHA,GL_UNSIGNED_BYTE,mask);
        free(mask);
#ifdef VINEYARD
        if(vineyard && id){
            const char *names[]={"","piste","lieu1","lieu2","lieu3","lieu4","lieu5","lieu6","obstacles"};
            unsigned char *data=painting(names[id],&x,&y);
            glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,x,y,0,GL_RGBA,GL_UNSIGNED_BYTE,data);
            WebPFree(data);
        }
#endif
    }
    glEnableVertexAttribArray(0);
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA,GL_ONE_MINUS_SRC_ALPHA);
    // Render whole frames. Read only the band from ahead of the driver
    // to just behind the wheel contact (GLES counts rows from the bottom).
    int first=h*17/100,rows=h*42/100-first;
    if(sharp || shore) {first=0;rows=h;glDisable(GL_DITHER);}
    unsigned char *pixels=malloc(w*rows*4);
    char name[64];
    int n;
    while(scanf("%63s%d",name,&n)==2) {
        if(!strcmp(name,"frame")) {
            glColorMask(1,1,1,1);
            glDepthMask(GL_TRUE);
            glClear(GL_COLOR_BUFFER_BIT|GL_DEPTH_BUFFER_BIT);
            glDepthFunc(GL_LEQUAL);
            for(int i=0;i<n;i++) {
                int count;
                float alpha;
                int id;
                if(scanf("%d%f%d",&count,&alpha,&id)!=3 || getchar()!=(sharp && count ? ' ' : '\n')) return 9;
                if(!count) {
                    glDisable(GL_DEPTH_TEST);
                    glDisableVertexAttribArray(1);
                    const GLfloat quad[]={0,0,1,0,0,1,1,1};
                    glUseProgram(program);
                    glVertexAttribPointer(0,2,GL_FLOAT,GL_FALSE,0,quad);
                    glDrawArrays(GL_TRIANGLE_STRIP,0,4);
                    if(vineyard) glColorMask(0,1,1,1);
                } else {
                    if(sharp) {
                        float x,y,z,a,b,c,d,left,right,width,height;
                        if(scanf("%f%f%f%f%f%f%f%f%f%f%f",&x,&y,&z,&a,&b,&c,&d,
                                 &left,&right,&width,&height)!=11 || getchar()!='\n') return 15;
                        glUseProgram(mesh);
                        glUniform2f(glGetUniformLocation(mesh,"pixels"),x,y);
                        glUniform2f(glGetUniformLocation(mesh,"paint"),1,z>0 ? -z : 1);
                        glUniform4f(glGetUniformLocation(mesh,"rockMap"),a,b,c,d);
                        glUniform4f(glGetUniformLocation(mesh,"rockLimits"),left,right,width/3,height/3);
                        glUniform1i(glGetUniformLocation(mesh,"sheet"),2);
                    }
                    glBindTexture(GL_TEXTURE_2D,20+abs(id));
                    GLfloat *points=malloc(5*count*sizeof(float));
                    if(fread(points,sizeof(float),count*5,stdin)!=(size_t)count*5) return 10;
                    if(sharp) for(int j=3;j<count*5;j+=5) points[j]=1-points[j];
                    glUseProgram(mesh);
                    glUniform4f(glGetUniformLocation(mesh,"ink"),id<0,0,1,alpha);
                    if(points[4]>0) glEnable(GL_DEPTH_TEST); else glDisable(GL_DEPTH_TEST);
                    glDepthMask(alpha>=1);
                    glUniform1i(glGetUniformLocation(mesh,"mask"),2);
                    if(clipped) glUniform1i(glGetUniformLocation(mesh,"sheet"),2);
                    glEnableVertexAttribArray(1);
                    glVertexAttribPointer(1,1,GL_FLOAT,GL_FALSE,20,points+4);
                    glVertexAttribPointer(0,4,GL_FLOAT,GL_FALSE,20,points);
                    glDrawArrays(GL_TRIANGLES,0,count);
                    free(points);
                }
            }
            glReadPixels(0,first,w,rows,GL_RGBA,GL_UNSIGNED_BYTE,pixels);
            if(glGetError()) return 3;
            fwrite(pixels,4,w*rows,stdout);
        } else {
            glUseProgram(program);
            GLint location=glGetUniformLocation(program,name);
            float v[4];
            if(n>4 || n<1) return 11;
            for(int j=0;j<n;j++) if(scanf("%f",v+j)!=1) return 12;
            if(clipped){
                glUseProgram(mesh);
                GLint m=glGetUniformLocation(mesh,name);
                if(n==4) glUniform4fv(m,1,v);
                glUniform2f(glGetUniformLocation(mesh,"resolution"),w,h);
                glUseProgram(program);
            }
            if(n==4) glUniform4fv(location,1,v);
            else if(n==3) glUniform3fv(location,1,v);
            else if(n==2) glUniform2fv(location,1,v);
            else if(!strcmp(name,"uTop")) glUniform1f(location,v[0]);
            else glUniform1i(location,v[0]);
        }
    }
    free(pixels);
    return 0;
}
