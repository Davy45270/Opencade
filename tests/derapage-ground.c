// One-pixel GLES probe for the production fragment shader, without a window.
#include <EGL/egl.h>
#include <GLES2/gl2.h>
#include <stdio.h>
#include <stdlib.h>

static GLuint program;
static void attach(GLenum type, const char *source) {
    GLuint shader=glCreateShader(type);
    glShaderSource(shader,1,&source,NULL);
    glCompileShader(shader);
    GLint ok;
    glGetShaderiv(shader,GL_COMPILE_STATUS,&ok);
    if (!ok) {
        char log[4096];
        glGetShaderInfoLog(shader,sizeof log,NULL,log);
        fprintf(stderr,"%s\n",log);
        exit(2);
    }
    glAttachShader(program,shader);
}
#define U(name) glGetUniformLocation(program,#name)
static void pixel(void) {
    unsigned char rgba[4];
    glDrawArrays(GL_TRIANGLES,0,3);
    glReadPixels(0,0,1,1,GL_RGBA,GL_UNSIGNED_BYTE,rgba);
    if (glGetError()) exit(3);
    printf("%d %d %d\n",rgba[0],rgba[1],rgba[2]);
}

int main(void) {
    EGLDisplay display=eglGetDisplay(EGL_DEFAULT_DISPLAY);
    EGLint configAttrs[]={EGL_SURFACE_TYPE,EGL_PBUFFER_BIT,EGL_RENDERABLE_TYPE,EGL_OPENGL_ES2_BIT,EGL_RED_SIZE,8,EGL_NONE};
    EGLint surfaceAttrs[]={EGL_WIDTH,1,EGL_HEIGHT,1,EGL_NONE};
    EGLint contextAttrs[]={EGL_CONTEXT_CLIENT_VERSION,2,EGL_NONE};
    EGLConfig config;
    EGLint count;
    if (!eglInitialize(display,NULL,NULL) || !eglChooseConfig(display,configAttrs,&config,1,&count) || !count) return 4;
    EGLSurface surface=eglCreatePbufferSurface(display,config,surfaceAttrs);
    EGLContext context=eglCreateContext(display,config,EGL_NO_CONTEXT,contextAttrs);
    if (surface==EGL_NO_SURFACE || context==EGL_NO_CONTEXT || !eglMakeCurrent(display,surface,surface,context)) return 5;
    char fragment[65536]={0};
    if (!fread(fragment,1,sizeof fragment-1,stdin)) return 6;
    program=glCreateProgram();
    attach(GL_VERTEX_SHADER,"attribute vec2 p; varying vec2 outTexCoord; void main(){gl_Position=vec4(p,0.,1.);outTexCoord=vec2(.5);}");
    attach(GL_FRAGMENT_SHADER,fragment);
    glBindAttribLocation(program,0,"p");
    glLinkProgram(program);
    glUseProgram(program);
    const GLfloat triangle[]={-1,-1,3,-1,-1,3};
    glVertexAttribPointer(0,2,GL_FLOAT,GL_FALSE,0,triangle);
    glEnableVertexAttribArray(0);
    // Flat blue asphalt, orange pad, black and white checks.
    const unsigned char atlas[]={32,48,96,255,240,125,22,255,0,0,0,255,255,255,255,255};
    glBindTexture(GL_TEXTURE_2D,1);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,GL_NEAREST);
    glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,4,1,0,GL_RGBA,GL_UNSIGNED_BYTE,atlas);
    glUniform4f(U(uAsphalt),.125,.5,0,0);
    glUniform4f(U(uBoost),.375,.5,0,0);
    glUniform4f(U(uBox),-100,-100,.005,9);
    glUniform4f(U(uCamera),0,0,1,0);
    glUniform4f(U(uFinish),50,50,0,10);
    glUniform4f(U(uView),0,360,212,2160);
    glUniform4f(U(uLens),220,6,4,0);
    if (U(uLava)>=0) {
        // The centre pixel samples (14,0). Move one rectangle at a time
        // across it, leaving the other zones at zero length.
        glUniform4f(U(uLava),.375,.5,0,0);
        glUniform4f(U(uRamp),.875,.5,0,0);
        glUniform4f(U(uGap),.625,.5,0,0);
        glUniform4f(U(uDeck),.125,.5,0,0);
        glUniform1i(U(uField),1);
        glUniform1i(U(uMark),2);
        unsigned char field[]={0,0,0,0},mark[]={0,128,128,255};
        for(int i=1;i<=2;i++) {
            glActiveTexture(GL_TEXTURE0+i);
            glBindTexture(GL_TEXTURE_2D,1+i);
            glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_NEAREST);
            glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,1,1,0,GL_RGBA,GL_UNSIGNED_BYTE,i==1?field:mark);
        }
        pixel();
        field[0]=128;
        glActiveTexture(GL_TEXTURE1);
        glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,1,1,0,GL_RGBA,GL_UNSIGNED_BYTE,field);
        glUniform4f(U(uAxis5),13,0,0,1);
        glUniform4f(U(uSize5),5,2,5,0);
        glUniform4f(U(uAxis6),13,0,0,1);
        glUniform4f(U(uSize6),2.875,1.3,5,0);
        for (int i=-1;i<=1;i++) {
            glUniform4f(U(uAxis6),13,4*i,0,1);
            pixel();
        }
        glUniform4f(U(uAxis6),12,0,0,1);
        pixel();
        return 0;
    }
    if (U(uWood)>=0) {
        // Sweep from asphalt through stone to wood. Sample the inner,
        // middle and outer parts of the stripe with the river fully open.
        glUniform4f(U(uBridge),0,0,50,0);
        glUniform4f(U(uRiver),50,.02,1,1);
        glUniform4f(U(uStripe),.375,.5,0,0);
        glUniform4f(U(uWood),.875,.5,0,0);
        glUniform1i(U(uField),1);
        glUniform1i(U(uMark),2);
        for (int i=1;i<=2;i++) {
            glActiveTexture(GL_TEXTURE0+i);
            glBindTexture(GL_TEXTURE_2D,1+i);
            glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_NEAREST);
        }
        for (int i=0;i<=16;i++) {
            const unsigned char mark[]={0,128,255*i/16,0};
            glActiveTexture(GL_TEXTURE2);
            glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,1,1,0,GL_RGBA,GL_UNSIGNED_BYTE,mark);
            glActiveTexture(GL_TEXTURE1);
            for (int j=0;j<3;j++) {
                float d=.1f+.6f*j;
                const unsigned char field[]={128+3*d,255*(4+d)/6,255,128};
                glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,1,1,0,GL_RGBA,GL_UNSIGNED_BYTE,field);
                pixel();
            }
        }
        return 0;
    }
    glUniform4f(U(uPad0),14,0,.4,0);
    pixel();
    glUniform4f(U(uPad0),14,3,.4,0);
    pixel();
    // Course 30, 7.4 s, lower left sample (33,630).
    glUniform4f(U(uView),-147,360,-98,1723.2);
    glUniform4f(U(uCamera),.452126,-35.742954,.84407,-.53624);
    glUniform4f(U(uPad0),-4.450043,-37.121713,.4,0);
    pixel();
    glUniform4f(U(uPad0),0,0,0,0);
    pixel();
    glUniform4f(U(uCamera),0,0,1,0);
    glUniform4f(U(uView),0,360,212,2160);
    glUniform4f(U(uFinish),13.5,-5.5,0,10);
    for(int zoom=4;zoom>=1;zoom/=4) {
        glUniform4f(U(uLens),220,6,zoom,0);
        glUniform4f(U(uChecks),.625,.5,0,0);
        pixel();
        glUniform4f(U(uChecks),.875,.5,0,0);
        pixel();
    }
    // Cross both wide rows and two neighbouring columns, then sweep the blend.
    for(int row=0;row<2;row++) for(int col=0;col<2;col++) {
        glUniform4f(U(uFinish),13.5+row,-4.5-col,0,10);
        pixel();
    }
    glUniform4f(U(uChecks),.625,.5,0,0);
    glUniform4f(U(uFinish),13.5,-5.5,0,10);
    for(int i=0;i<=16;i++) {
        glUniform4f(U(uLens),220,6,1+i/5.f,0);
        pixel();
    }
    // Sweep across a byte carry in the packed field. The white line ends at d=0.
    glUniform4f(U(uFinish),50,50,0,10);
    glUniform4f(U(uView),0,360,20,1800);
    glUniform4f(U(uLens),220,6,4,0);
    glUniform4f(U(uStripe),.625,.5,0,0);
    glUniform1i(U(uField),1);
    glActiveTexture(GL_TEXTURE1);
    glBindTexture(GL_TEXTURE_2D,2);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,GL_LINEAR);
    unsigned char *field=calloc(1024*4,1);
    for(int i=0;i<1024;i++) {
        field[i*4]=i<1?127:128;
        field[i*4+1]=i<1?128:127;
    }
    glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,1024,1,0,GL_RGBA,GL_UNSIGNED_BYTE,field);
    // Use the first pair and a binary step. At texel 512 low precision
    // drivers can round the whole sweep to just two grid positions.
    for(int i=-6;i<=6;i++) {
        glUniform4f(U(uBox),-1-i/256.f,-512,1./1024,9);
        pixel();
    }
    free(field);
    return 0;
}
