// Orthographic sample of the production road, with the actual WebP texels.
#include "derapage-egl.h"
#include <webp/decode.h>

int main(int argc,char **argv) {
    int status=start(512,512);
    if(status) return status;
    char fragment[65536]={0};
    if(!fread(fragment,1,sizeof fragment-1,stdin)) return 6;
    program=glCreateProgram();
    attach(GL_VERTEX_SHADER,"attribute vec2 p;varying vec2 outTexCoord;void main(){gl_Position=vec4(p,0.,1.);outTexCoord=p;}");
    attach(GL_FRAGMENT_SHADER,fragment);
    glBindAttribLocation(program,0,"p");
    glLinkProgram(program);
    glUseProgram(program);
    FILE *file=fopen(argc>=2 ? argv[1] : "public/derapage/bocage/piste.webp","rb");
    if(!file) return 7;
    static unsigned char data[4000000];
    int w,h;
    size_t bytes=fread(data,1,sizeof data,file);
    fclose(file);
    unsigned char *rgba=WebPDecodeRGBA(data,bytes,&w,&h);
    if(!rgba) return 8;
    glBindTexture(GL_TEXTURE_2D,1);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_LINEAR);
    glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,w,h,0,GL_RGBA,GL_UNSIGNED_BYTE,rgba);
    WebPFree(rgba);
    if(argc==3) {
        file=fopen(argv[2],"rb");
        if(!file) return 7;
        bytes=fread(data,1,sizeof data,file);
        fclose(file);
        rgba=WebPDecodeRGBA(data,bytes,&w,&h);
        if(!rgba) return 8;
        glActiveTexture(GL_TEXTURE1);
        glBindTexture(GL_TEXTURE_2D,2);
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_LINEAR);
        glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,w,h,0,GL_RGBA,GL_UNSIGNED_BYTE,rgba);
        WebPFree(rgba);
        glUniform1i(U(horizon),1);
    }
    glUniform4f(U(uAsphalt),295.5/w,731.5/h,301./w,301./h);
    glUniform3f(U(uRoadMean),.22,.27,.32);
    glUniform4f(U(uFinish),50,50,0,10);
    glUniform4f(U(uPad0),50,50,0,1);
    glUniform4f(U(uPad2),50,50,0,1);
    glUniform4f(U(uPad3),50,50,0,1);
    glUniform4f(U(uPad1),50,50,0,1);
    const GLfloat triangle[]={-1,-1,3,-1,-1,3};
    glVertexAttribPointer(0,2,GL_FLOAT,GL_FALSE,0,triangle);
    glEnableVertexAttribArray(0);
    glDrawArrays(GL_TRIANGLES,0,3);
    glReadPixels(0,0,512,512,GL_RGBA,GL_UNSIGNED_BYTE,data);
    if(glGetError()) return 9;
    fwrite(data,4,512*512,stdout);
    return 0;
}
