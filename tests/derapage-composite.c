// Replay the Phaser ground and the projected background triangles in display order.
#include "derapage-egl.h"
#include <string.h>

static void linkProgram(const char *vertex,const char *fragment) {
    program=glCreateProgram();
    attach(GL_VERTEX_SHADER,vertex);
    attach(GL_FRAGMENT_SHADER,fragment);
    glBindAttribLocation(program,0,"p");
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
    if(argc!=4) return 1;
    int w=atoi(argv[1]),h=atoi(argv[2]),status=start(w,h);
    if(status) return status;
    char fragment[65536]={0};
    FILE *source=fopen(argv[3],"r");
    if(!source || !fread(fragment,1,sizeof fragment-1,source)) return 6;
    fclose(source);
    linkProgram("attribute vec2 p; void main(){gl_Position=vec4(p,0.,1.);}",
        "precision mediump float; uniform vec4 ink; void main(){gl_FragColor=ink;}");
    GLuint mesh=program;
    linkProgram("attribute vec2 p; uniform float uTop; varying vec2 outTexCoord;"
        "void main(){outTexCoord=p;gl_Position=vec4(2.*p.x-1.,p.y*(2.-uTop/320.)-1.,0.,1.);}",fragment);
    texture(0,1024);
    texture(5,256);
    texture(1,16);
    glEnableVertexAttribArray(0);
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA,GL_ONE_MINUS_SRC_ALPHA);
    // Render whole frames. Read only the band from ahead of the driver
    // to just behind the wheel contact (GLES counts rows from the bottom).
    int first=h*17/100,rows=h*42/100-first;
    unsigned char *pixels=malloc(w*rows*4);
    char name[64];
    int n;
    while(scanf("%63s%d",name,&n)==2) {
        if(!strcmp(name,"frame")) {
            glClear(GL_COLOR_BUFFER_BIT);
            for(int i=0;i<n;i++) {
                int count;
                float alpha;
                if(scanf("%d%f",&count,&alpha)!=2) return 9;
                if(!count) {
                    const GLfloat quad[]={0,0,1,0,0,1,1,1};
                    glUseProgram(program);
                    glVertexAttribPointer(0,2,GL_FLOAT,GL_FALSE,0,quad);
                    glDrawArrays(GL_TRIANGLE_STRIP,0,4);
                } else {
                    GLfloat *points=malloc(2*count*sizeof(float));
                    for(int j=0;j<count*2;j++) if(scanf("%f",points+j)!=1) return 10;
                    glUseProgram(mesh);
                    glUniform4f(glGetUniformLocation(mesh,"ink"),0,0,1,alpha);
                    glVertexAttribPointer(0,2,GL_FLOAT,GL_FALSE,0,points);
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
