/**
 * BFonctions communes
 */
const ShaderFunctions = {
    rotateColors: `
  vec3 rotateRGB(vec3 color, float roll, float pitch, float yaw) {
    // Sauvegarder la luminosité originale
    float originalLuminance = dot(color, vec3(0.299, 0.587, 0.114));
    
    float cosa = cos(yaw);
    float sina = sin(yaw);
    float cosb = cos(pitch);
    float sinb = sin(pitch);
    float cosc = cos(roll);
    float sinc = sin(roll);
    
    mat3 rotMatrix = mat3(
      cosa*cosb, cosa*sinb*sinc - sina*cosc, cosa*sinb*cosc + sina*sinc,
      sina*cosb, sina*sinb*sinc + cosa*cosc, sina*sinb*cosc - cosa*sinc,
      -sinb, cosb*sinc, cosb*cosc
    );
    
    vec3 rotated = rotMatrix * color;
    
    // Ramener dans [0, 1] en préservant les proportions
    float minVal = min(min(rotated.r, rotated.g), rotated.b);
    if (minVal < 0.0) {
      rotated -= minVal; // Décaler pour avoir tout positif
    }
    
    float maxVal = max(max(rotated.r, rotated.g), rotated.b);
    if (maxVal > 1.0) {
      rotated /= maxVal; // Normaliser
    }
    
    // Restaurer la luminosité originale
    float newLuminance = dot(rotated, vec3(0.299, 0.587, 0.114));
    if (newLuminance > 0.0001) {
      rotated *= originalLuminance / newLuminance;
    }
    
    return clamp(rotated, 0.0, 1.0);
  }
 `
};
/**
 * Bibliothèque de shaders pour filtres d'image
 */
const GPUShaders = {
  // Shader d'inversion de luminosité
  invertLuminosity: `#version 300 es
    precision highp float;
    uniform sampler2D u_image;
    in vec2 v_texCoord;
    out vec4 outColor;
    
    vec3 rgbToHsl(vec3 rgb) {
      float maxC = max(max(rgb.r, rgb.g), rgb.b);
      float minC = min(min(rgb.r, rgb.g), rgb.b);
      float delta = maxC - minC;
      
      float h = 0.0;
      float s = 0.0;
      float l = (maxC + minC) / 2.0;
      
      if (delta > 0.0) {
        s = l < 0.5 ? delta / (maxC + minC) : delta / (2.0 - maxC - minC);
        
        if (rgb.r == maxC) {
          h = (rgb.g - rgb.b) / delta + (rgb.g < rgb.b ? 6.0 : 0.0);
        } else if (rgb.g == maxC) {
          h = (rgb.b - rgb.r) / delta + 2.0;
        } else {
          h = (rgb.r - rgb.g) / delta + 4.0;
        }
        h /= 6.0;
      }
      
      return vec3(h, s, l);
    }
    
    float hueToRgb(float p, float q, float t) {
      if (t < 0.0) t += 1.0;
      if (t > 1.0) t -= 1.0;
      if (t < 1.0/6.0) return p + (q - p) * 6.0 * t;
      if (t < 1.0/2.0) return q;
      if (t < 2.0/3.0) return p + (q - p) * (2.0/3.0 - t) * 6.0;
      return p;
    }
    
    vec3 hslToRgb(vec3 hsl) {
      float h = hsl.x;
      float s = hsl.y;
      float l = hsl.z;
      
      if (s == 0.0) {
        return vec3(l);
      }
      
      float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
      float p = 2.0 * l - q;
      
      return vec3(
        hueToRgb(p, q, h + 1.0/3.0),
        hueToRgb(p, q, h),
        hueToRgb(p, q, h - 1.0/3.0)
      );
    }
    
    void main() {
      vec4 color = texture(u_image, v_texCoord);
      
      if (color.r > 0.0 || color.g > 0.0 || color.b > 0.0) {
        vec3 hsl = rgbToHsl(color.rgb);
        hsl.z = 1.0 - hsl.z;
        color.rgb = hslToRgb(hsl);
      }
      
      outColor = color;
    }
  `,

  // Shader de décalage des couleurs
    colorOffset: `#version 300 es
    precision highp float;
    uniform sampler2D u_image;
    uniform float u_offset;  // Décalage des couleurs
    in vec2 v_texCoord;
    out vec4 outColor;
    
    vec3 rgbToHsl(vec3 rgb) {
        float maxC = max(max(rgb.r, rgb.g), rgb.b);
        float minC = min(min(rgb.r, rgb.g), rgb.b);
        float delta = maxC - minC;
        
        float h = 0.0;
        float s = 0.0;
        float l = (maxC + minC) / 2.0;
        
        if (delta > 0.0) {
        s = l < 0.5 ? delta / (maxC + minC) : delta / (2.0 - maxC - minC);
        
        if (rgb.r == maxC) {
            h = (rgb.g - rgb.b) / delta + (rgb.g < rgb.b ? 6.0 : 0.0);
        } else if (rgb.g == maxC) {
            h = (rgb.b - rgb.r) / delta + 2.0;
        } else {
            h = (rgb.r - rgb.g) / delta + 4.0;
        }
        h /= 6.0;
        }
        
        return vec3(h, s, l);
    }
    
    float hueToRgb(float p, float q, float t) {
        if (t < 0.0) t += 1.0;
        if (t > 1.0) t -= 1.0;
        if (t < 1.0/6.0) return p + (q - p) * 6.0 * t;
        if (t < 1.0/2.0) return q;
        if (t < 2.0/3.0) return p + (q - p) * (2.0/3.0 - t) * 6.0;
        return p;
    }
    
    vec3 hslToRgb(vec3 hsl) {
        float h = hsl.x;
        float s = hsl.y;
        float l = hsl.z;
        
        if (s == 0.0) {
        return vec3(l);
        }
        
        float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
        float p = 2.0 * l - q;
        
        return vec3(
        hueToRgb(p, q, h + 1.0/3.0),
        hueToRgb(p, q, h),
        hueToRgb(p, q, h - 1.0/3.0)
        );
    }
    
    void main() {
        vec4 color = texture(u_image, v_texCoord);
        
        if (color.r > 0.0 || color.g > 0.0 || color.b > 0.0) {
        vec3 hsl = rgbToHsl(color.rgb);
        
        // ✅ CORRECTION : Ajouter l'offset et garder entre 0.0 et 1.0
        hsl.x = hsl.x + u_offset;
        
        // Wrap around : si > 1.0, soustraire 1.0 ; si < 0.0, ajouter 1.0
        hsl.x = fract(hsl.x);  // Encore mieux : fract() fait ça automatiquement !
        
        color.rgb = hslToRgb(hsl);
        }
        
        outColor = color;
    }
  `,
  
  // Flou gaussien
  blur: `#version 300 es
    precision highp float;
    uniform sampler2D u_image;
    in vec2 v_texCoord;
    out vec4 outColor;
    
    void main() {
        vec2 texelSize = 1.0 / vec2(textureSize(u_image, 0));
        vec4 color = vec4(0.0);
        
        // Rayon de 1 au lieu de 2 = flou plus léger
        for (int x = -1; x <= 1; x++) {
        for (int y = -1; y <= 1; y++) {
            color += texture(u_image, v_texCoord + vec2(x, y) * texelSize);
        }
        }
        
        outColor = color / 9.0; // 3x3 = 9 pixels
    }
  `,

// Décalage des canaux de couleur r, g, ou b
  colorRotateChannel: `#version 300 es
    precision highp float;
    uniform sampler2D u_image;
    uniform float u_offset;   // Décalage (-1.0 à 1.0)
    uniform float u_channel;
    in vec2 v_texCoord;
    out vec4 outColor;
    
    vec3 rgbToHsl(vec3 rgb) {
      float maxC = max(max(rgb.r, rgb.g), rgb.b);
      float minC = min(min(rgb.r, rgb.g), rgb.b);
      float delta = maxC - minC;
      
      float h = 0.0;
      float s = 0.0;
      float l = (maxC + minC) / 2.0;
      
      if (delta > 0.0001) {
        s = l < 0.5 ? delta / (maxC + minC) : delta / (2.0 - maxC - minC);
        
        if (rgb.r >= maxC - 0.0001) {
          h = (rgb.g - rgb.b) / delta + (rgb.g < rgb.b ? 6.0 : 0.0);
        } else if (rgb.g >= maxC - 0.0001) {
          h = (rgb.b - rgb.r) / delta + 2.0;
        } else {
          h = (rgb.r - rgb.g) / delta + 4.0;
        }
        h /= 6.0;
      }
      
      return vec3(h, s, l);
    }
    
    float hueToRgb(float p, float q, float t) {
      if (t < 0.0) t += 1.0;
      if (t > 1.0) t -= 1.0;
      if (t < 1.0/6.0) return p + (q - p) * 6.0 * t;
      if (t < 1.0/2.0) return q;
      if (t < 2.0/3.0) return p + (q - p) * (2.0/3.0 - t) * 6.0;
      return p;
    }
    
    vec3 hslToRgb(vec3 hsl) {
      float h = hsl.x;
      float s = hsl.y;
      float l = hsl.z;
      
      if (s < 0.0001) {
        return vec3(l);
      }
      
      float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
      float p = 2.0 * l - q;
      
      return vec3(
        hueToRgb(p, q, h + 1.0/3.0),
        hueToRgb(p, q, h),
        hueToRgb(p, q, h - 1.0/3.0)
      );
    }
    
    void main() {
      vec4 color = texture(u_image, v_texCoord);
      
      if (u_channel < 0.5) {
        // Canal 0 = Rouge
        color.r = clamp(color.r + u_offset, 0.0, 1.0);
        
      } else if (u_channel < 1.5) {
        // Canal 1 = Vert
        color.g = clamp(color.g + u_offset, 0.0, 1.0);
        
      } else if (u_channel < 2.5) {
        // Canal 2 = Bleu
        color.b = clamp(color.b + u_offset, 0.0, 1.0);
        
      } else {
        // Canal 3 = Teinte (HSL)
        vec3 hsl = rgbToHsl(color.rgb);
        hsl.x = fract(hsl.x + u_offset);
        color.rgb = hslToRgb(hsl);
      }
      
      outColor = color;
    }
`,

  sharpen: `#version 300 es
    precision highp float;
    uniform sampler2D u_image;
    uniform float u_amount; // Intensité de la netteté (0.0 à 2.0)
    in vec2 v_texCoord;
    out vec4 outColor;
    
    void main() {
        vec2 texelSize = 1.0 / vec2(textureSize(u_image, 0));
        
        // Noyau de netteté (sharpen kernel)
        vec4 center = texture(u_image, v_texCoord);
        vec4 top = texture(u_image, v_texCoord + vec2(0.0, texelSize.y));
        vec4 bottom = texture(u_image, v_texCoord - vec2(0.0, texelSize.y));
        vec4 left = texture(u_image, v_texCoord - vec2(texelSize.x, 0.0));
        vec4 right = texture(u_image, v_texCoord + vec2(texelSize.x, 0.0));
        
        // Filtre de netteté : center * 5 - voisins
        vec4 sharpened = center * (1.0 + 4.0 * u_amount) - (top + bottom + left + right) * u_amount;
        
        outColor = sharpened;
    }
  `,
  
  // Saturation
  saturation: `#version 300 es
    precision highp float;
    uniform sampler2D u_image;
    uniform float u_saturation;  // ← Paramètre dynamique
    in vec2 v_texCoord;
    out vec4 outColor;
    
    void main() {
      vec4 color = texture(u_image, v_texCoord);
      float gray = dot(color.rgb, vec3(0.299, 0.587, 0.114));
      outColor = vec4(mix(vec3(gray), color.rgb, u_saturation), color.a);
    }
  `,
  
  // Noir et blanc
  grayscale: `#version 300 es
    precision highp float;
    uniform sampler2D u_image;
    in vec2 v_texCoord;
    out vec4 outColor;
    
    void main() {
      vec4 color = texture(u_image, v_texCoord);
      float gray = dot(color.rgb, vec3(0.299, 0.587, 0.114));
      outColor = vec4(vec3(gray), color.a);
    }
  `,

  // Rotation des positions
  rotatePos:  `#version 300 es
    precision highp float;
    uniform sampler2D u_image;
    uniform float u_roll;
    uniform float u_pitch;
    uniform float u_yaw;
    in vec2 v_texCoord;
    out vec4 outColor;
    
    ${ShaderFunctions.rotate}
    
    void main() {
      vec3 pos = vec3(v_texCoord - 0.5, 0.0);
      vec3 rotated = rotateByMatrix(pos, u_roll, u_pitch, u_yaw);
      outColor = texture(u_image, rotated.xy + 0.5);
    }
  `,

   rotateColors: `#version 300 es
    precision highp float;
    uniform sampler2D u_image;
    uniform float u_roll;   // Rotation autour de l'axe rouge
    uniform float u_pitch;  // Rotation autour de l'axe vert
    uniform float u_yaw;    // Rotation autour de l'axe bleu
    in vec2 v_texCoord;
    out vec4 outColor;
    
    ${ShaderFunctions.rotateColors}
    
    void main() {
      vec4 color = texture(u_image, v_texCoord);

      float d = length(v_texCoord);
      float angle = d * 3.14159; // Rotation dépendant de la distance au centre
      
      // Appliquer la rotation aux couleurs RGB
      //color.rgb = rotateRGB(color.rgb, u_roll * angle, u_pitch * angle, u_yaw * angle);
      
      // Appliquer la rotation aux couleurs RGB
      color.rgb = vec3(color.r, color.g, color.b);
      
      outColor = color;
    }
  `,
  
  // Contraste
  contrast: `#version 300 es
    precision highp float;
    uniform sampler2D u_image;
    in vec2 v_texCoord;
    out vec4 outColor;
    
    void main() {
      vec4 color = texture(u_image, v_texCoord);
      float contrast = 1.5; // Augmente le contraste de 50%
      color.rgb = ((color.rgb - 0.5) * contrast) + 0.5;
      outColor = color;
    }
  `,
  
  // Sépia
  sepia: `#version 300 es
    precision highp float;
    uniform sampler2D u_image;
    in vec2 v_texCoord;
    out vec4 outColor;
    
    void main() {
      vec4 color = texture(u_image, v_texCoord);
      
      float r = color.r * 0.393 + color.g * 0.769 + color.b * 0.189;
      float g = color.r * 0.349 + color.g * 0.686 + color.b * 0.168;
      float b = color.r * 0.272 + color.g * 0.534 + color.b * 0.131;
      
      outColor = vec4(r, g, b, color.a);
    }
  `,
  
  // Détection de contours (Sobel)
  edges: `#version 300 es
    precision highp float;
    uniform sampler2D u_image;
    in vec2 v_texCoord;
    out vec4 outColor;
    
    void main() {
      vec2 texelSize = 1.0 / vec2(textureSize(u_image, 0));
      
      // Matrices de Sobel
      float gx = 0.0;
      float gy = 0.0;
      
      for (int x = -1; x <= 1; x++) {
        for (int y = -1; y <= 1; y++) {
          vec2 offset = vec2(x, y) * texelSize;
          float intensity = dot(texture(u_image, v_texCoord + offset).rgb, vec3(0.299, 0.587, 0.114));
          
          gx += intensity * float(x);
          gy += intensity * float(y);
        }
      }
      
      float edge = sqrt(gx * gx + gy * gy);
      outColor = vec4(vec3(edge), 1.0);
    }
  `
};