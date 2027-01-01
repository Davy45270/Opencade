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
static int start(int width,int height) {
    EGLDisplay display=eglGetDisplay(EGL_DEFAULT_DISPLAY);
    EGLint configAttrs[]={EGL_SURFACE_TYPE,EGL_PBUFFER_BIT,EGL_RENDERABLE_TYPE,EGL_OPENGL_ES2_BIT,EGL_RED_SIZE,8,EGL_GREEN_SIZE,8,EGL_BLUE_SIZE,8,EGL_DEPTH_SIZE,16,EGL_NONE};
    EGLint surfaceAttrs[]={EGL_WIDTH,width,EGL_HEIGHT,height,EGL_NONE};
    EGLint contextAttrs[]={EGL_CONTEXT_CLIENT_VERSION,2,EGL_NONE};
    EGLConfig config;
    EGLint count;
    if (!eglInitialize(display,NULL,NULL) || !eglChooseConfig(display,configAttrs,&config,1,&count) || !count) return 4;
    EGLSurface surface=eglCreatePbufferSurface(display,config,surfaceAttrs);
    EGLContext context=eglCreateContext(display,config,EGL_NO_CONTEXT,contextAttrs);
    if (surface==EGL_NO_SURFACE || context==EGL_NO_CONTEXT || !eglMakeCurrent(display,surface,surface,context)) return 5;
    return 0;
}
