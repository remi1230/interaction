/**
 * Processeur d'image GPU utilisant WebGL
 */
class GPUImageProcessor {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', { 
      preserveDrawingBuffer: true,
      premultipliedAlpha: false 
    });
    
    if (!this.gl) {
      console.error('WebGL2 non supporté');
      return;
    }
    
    this.setupWebGL();
  }
  
  setupWebGL() {
    const gl = this.gl;

    // Setup géométrie (quad plein écran)
    const positions = new Float32Array([
      -1, -1,  1, -1,  -1, 1,
      -1, 1,   1, -1,  1, 1,
    ]);
    
    const texCoords = new Float32Array([
      0, 0,  1, 0,  0, 1,   // ← Changé : était 0, 1,  1, 1,  0, 0
      0, 1,  1, 0,  1, 1,   // ← Changé : était 0, 0,  1, 1,  1, 0
    ]);
    
    this.positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    
    this.texCoordBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.texCoordBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, texCoords, gl.STATIC_DRAW);
    
    // Créer la texture
    this.texture = gl.createTexture();
  }
  
  createProgram(vertexSource, fragmentSource) {
    const gl = this.gl;
    
    const vertexShader = this.compileShader(gl.VERTEX_SHADER, vertexSource);
    const fragmentShader = this.compileShader(gl.FRAGMENT_SHADER, fragmentSource);
    
    const program = gl.createProgram();
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error('Erreur de liaison:', gl.getProgramInfoLog(program));
      return null;
    }
    
    return program;
  }
  
  compileShader(type, source) {
    const gl = this.gl;
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error('Erreur de compilation:', gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    
    return shader;
  }
  
  /**
 * Applique un filtre GPU sur l'image du canvas
 * @param {ImageData} imageData Les données de l'image source
 * @param {Object} uniforms Paramètres à envoyer au shader (optionnel)
 * @returns {ImageData} Les données de l'image traitée
 */
applyFilter(imageData, uniforms = {}) {
  const gl = this.gl;
  const { width, height } = imageData;
  
  // Mettre à jour la taille du canvas WebGL
  this.canvas.width = width;
  this.canvas.height = height;
  gl.viewport(0, 0, width, height);
  
  // Uploader l'image dans la texture
  gl.bindTexture(gl.TEXTURE_2D, this.texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, imageData.data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  
  // Utiliser le programme
  gl.useProgram(this.program);
  
  // Setup attributs
  const positionLoc = gl.getAttribLocation(this.program, 'a_position');
  const texCoordLoc = gl.getAttribLocation(this.program, 'a_texCoord');
  
  gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
  gl.enableVertexAttribArray(positionLoc);
  gl.vertexAttribPointer(positionLoc, 2, gl.FLOAT, false, 0, 0);
  
  gl.bindBuffer(gl.ARRAY_BUFFER, this.texCoordBuffer);
  gl.enableVertexAttribArray(texCoordLoc);
  gl.vertexAttribPointer(texCoordLoc, 2, gl.FLOAT, false, 0, 0);
  
  // ========== AJOUT : Envoyer les uniforms au shader ==========
  for (const [name, value] of Object.entries(uniforms)) {
    const location = gl.getUniformLocation(this.program, name);
    if (location !== null) {
      if (typeof value === 'number') {
        gl.uniform1f(location, value);
      } else if (Array.isArray(value)) {
        if (value.length === 2) gl.uniform2fv(location, value);
        else if (value.length === 3) gl.uniform3fv(location, value);
        else if (value.length === 4) gl.uniform4fv(location, value);
      }
    }
  }
  // ============================================================
  
  // Dessiner
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  
  // Lire les pixels résultants
  const result = new Uint8ClampedArray(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, result);
  
  return new ImageData(result, width, height);
}
  
  /**
   * Charge un nouveau shader de filtre
   * @param {string} fragmentShaderSource Code GLSL du fragment shader
   */
  loadCustomShader(fragmentShaderSource) {
    const vertexShaderSource = `#version 300 es
      in vec2 a_position;
      in vec2 a_texCoord;
      out vec2 v_texCoord;
      
      void main() {
        gl_Position = vec4(a_position, 0.0, 1.0);
        v_texCoord = a_texCoord;
      }
    `;
    
    this.program = this.createProgram(vertexShaderSource, fragmentShaderSource);
  }
}