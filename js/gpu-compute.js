/**
 * Classe pour calculer les forces des modifiers sur GPU
 * @class GPUModifierCompute
 */
class GPUModifierCompute {
  constructor() {
    this.gpu = null;
    this.kernel = null;
    this.distanceKernel = null;
    this.useGPU = false;
    this.threshold = 100; // Nombre minimum d'avatars pour utiliser GPU
    this.lastAvatarCount = 0;
    this.lastModifierCount = 0;
    
    this.initGPU();
  }
  
  /**
   * Initialise GPU.js
   */
  initGPU() {
    try {
      // ✅ CORRECTION : Accéder à GPU via window ou l'objet GPU exporté
      let GPUConstructor;
      
      // Essayer différentes façons d'accéder à GPU
      if (typeof GPU !== 'undefined' && typeof GPU.GPU === 'function') {
        // Cas 1 : GPU.GPU (exporté dans un objet)
        GPUConstructor = GPU.GPU;
      } else if (typeof GPU === 'function') {
        // Cas 2 : GPU directement
        GPUConstructor = GPU;
      } else if (typeof window.GPU === 'function') {
        // Cas 3 : window.GPU
        GPUConstructor = window.GPU;
      } else if (typeof window.GPU === 'object' && typeof window.GPU.GPU === 'function') {
        // Cas 4 : window.GPU.GPU
        GPUConstructor = window.GPU.GPU;
      } else {
        throw new Error('GPU constructor introuvable');
      }
      
      console.log('✅ GPU Constructor trouvé:', GPUConstructor);
      
      this.gpu = new GPUConstructor({
        mode: 'gpu'
      });
      this.useGPU = true;
      console.log('✅ GPU.js initialisé avec succès');
      console.log('Mode:', this.gpu.mode);
    } catch (error) {
      console.warn('⚠️ GPU.js non disponible, fallback sur CPU:', error);
      this.useGPU = false;
    }
  }
  
  /**
   * Kernel GPU pour calculer les forces d'un seul type de modifier (attractor)
   */
    createAttractorKernel2D(avatarCount, modifierCount) {
        return this.gpu.createKernel(function(
            avatarX, avatarY,
            modifierX, modifierY,
            modifierAttract, modifierBrake,
            modifierDblForce,
            modifierLimAttract,
            weightDistMinMod
        ) {
            // ✅ 2D : x = modifier, y = avatar
            const modifierIndex = this.thread.x;
            const avatarIndex = this.thread.y;
            
            const avX = avatarX[avatarIndex];
            const avY = avatarY[avatarIndex];
            const modX = modifierX[modifierIndex];
            const modY = modifierY[modifierIndex];
            
            const attract = modifierAttract[modifierIndex];
            const brake = modifierBrake[modifierIndex];
            const dblForce = modifierDblForce[modifierIndex];
            const limAttract = modifierLimAttract[modifierIndex];
            
            // Calculer la force de CE modifier sur CET avatar
            const dx = modX - avX;
            const dy = modY - avY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            // Vérifier la limite d'attraction
            if (limAttract > 0 && dist > limAttract) {
                return [0, 0, dist];
            }
            
            if (dist > 0.001) {
                const att = attract * dblForce;
                const brakeFactor = Math.pow(dist / weightDistMinMod, brake);
                const forceStrength = att / brakeFactor;
                
                return [
                    50 * forceStrength * dx / dist,  // forceX
                    50 * forceStrength * dy / dist,  // forceY
                    dist                              // distance
                ];
            }
            
            return [0, 0, dist];
            
        }, {
            output: [modifierCount, avatarCount],  // ✅ 2D !
            immutable: false
        });
    }
  
  /**
   * Kernel pour calculer uniquement les distances (pour les couleurs)
   */
  createDistanceKernel(avatarCount, modifierCount) {
    return this.gpu.createKernel(function(
      avatarX, avatarY,
      modifierX, modifierY,
      modifierHue, modifierTint,
      weightDistMinMod
    ) {
      const i = this.thread.x;
      const m = this.thread.y;
      
      const avX = avatarX[i];
      const avY = avatarY[i];
      const modX = modifierX[m];
      const modY = modifierY[m];
      
      const dx = modX - avX;
      const dy = modY - avY;
      const dist = Math.sqrt(dx * dx + dy * dy) / weightDistMinMod;
      
      // Retourner [distance, hue, tint]
      this.color(dist, modifierHue[m], modifierTint[m], 1);
    }, {
      output: [avatarCount, modifierCount],
      pipeline: true
    });
  }
  
  /**
   * Prépare les données pour le GPU
   */
  prepareData(avatars, modifiers) {
    const avatarCount = avatars.length;
    const modifierCount = modifiers.length;
    
    // Arrays pour les avatars
    const avatarX = new Float32Array(avatarCount);
    const avatarY = new Float32Array(avatarCount);
    
    for (let i = 0; i < avatarCount; i++) {
      avatarX[i] = avatars[i].x;
      avatarY[i] = avatars[i].y;
    }
    
    // Arrays pour les modifiers
    const modifierX = new Float32Array(modifierCount);
    const modifierY = new Float32Array(modifierCount);
    const modifierAttract = new Float32Array(modifierCount);
    const modifierBrake = new Float32Array(modifierCount);
    const modifierDblForce = new Float32Array(modifierCount);
    const modifierLimAttract = new Float32Array(modifierCount);
    const modifierHue = new Float32Array(modifierCount);
    const modifierTint = new Float32Array(modifierCount);
    
    for (let m = 0; m < modifierCount; m++) {
      const mod = modifiers[m];
      modifierX[m] = mod.x;
      modifierY[m] = mod.y;
      modifierAttract[m] = mod.attract || 0;
      modifierBrake[m] = mod.brake || 1;
      modifierDblForce[m] = mod.dblForce || 1;
      modifierLimAttract[m] = mod.lim_attract || 0;
      modifierHue[m] = mod.color?.h || 0;
      modifierTint[m] = mod.tint || 0;
    }
    
    return {
      avatarX, avatarY,
      modifierX, modifierY,
      modifierAttract, modifierBrake,
      modifierDblForce, modifierLimAttract,
      modifierHue, modifierTint,
      avatarCount, modifierCount
    };
  }
  
  /**
   * Calcule les forces sur GPU
   */
  computeForcesGPU(avatars, modifiers, params = {}) {
    const data = this.prepareData(avatars, modifiers);
    
    // Recréer kernel si nécessaire
    if (!this.kernel2D || 
        this.lastAvatarCount !== data.avatarCount || 
        this.lastModifierCount !== data.modifierCount) {
        
        console.log(`🔧 Kernel 2D: ${data.avatarCount} avatars × ${data.modifierCount} modifiers`);
        
        if (this.kernel2D) {
        this.kernel2D.destroy();
        }
        
        this.kernel2D = this.createAttractorKernel2D(data.avatarCount, data.modifierCount);
        this.lastAvatarCount = data.avatarCount;
        this.lastModifierCount = data.modifierCount;
    }
    
    const weightDistMinMod = params.weightDistMinMod || 1;
    const startTime = performance.now();
    
    // Exécuter kernel 2D
    const result = this.kernel2D(
        data.avatarX, data.avatarY,
        data.modifierX, data.modifierY,
        data.modifierAttract, data.modifierBrake,
        data.modifierDblForce, data.modifierLimAttract,
        weightDistMinMod
    );
    
    const gpuTime = performance.now() - startTime;
    
    // ✅ Réduire les résultats 2D vers 1D
    // result[modifierIndex][avatarIndex] = [fx, fy, dist]
    
    for (let i = 0; i < avatars.length; i++) {
        if (!avatars[i].modifiersValues) {
            avatars[i].modifiersValues = { x: 0, y: 0 };
        }
        
        let totalFx = 0;
        let totalFy = 0;
        let minDist = 99999;
        
        // Sommer les forces de tous les modifiers
        for (let m = 0; m < modifiers.length; m++) {
            totalFx += result[i][m][0];  // forceX du modifier m sur avatar i
            totalFy += result[i][m][1];  // forceY du modifier m sur avatar i
            
            if (result[i][m][2] < minDist) {
                minDist = result[i][m][2];  // distance min
            }
        }
        
        avatars[i].modifiersValues.x += totalFx;
        avatars[i].modifiersValues.y += totalFy;
        avatars[i].distMinModifiers = minDist;
    }
    
    return {
        time: gpuTime,
        method: 'GPU-2D'
    };
  }
  
  /**
   * Calcule les forces sur CPU (ton code actuel)
   */
  computeForcesCPU(avatars, modifiers) {
    const startTime = performance.now();
    
    modifiers.forEach(mod => {
      avatars.forEach(av => {
        if (mod.modify && typeof mod.modify === 'function') {
          mod.modify(av);
        }
      });
    });
    
    const cpuTime = performance.now() - startTime;
    
    return {
      time: cpuTime,
      method: 'CPU'
    };
  }
  
  /**
   * Décide quelle méthode utiliser et calcule les forces
   */
  computeForces(avatars, modifiers, params = {}) {
    // Réinitialiser les valeurs des modifiers
    avatars.forEach(av => {
      if (!av.modifiersValues) {
        av.modifiersValues = { x: 0, y: 0 };
      }
      av.modifiersValues.x = 0;
      av.modifiersValues.y = 0;
      av.distMinModifiers = Infinity;
    });
    
    // Décider GPU ou CPU
    const shouldUseGPU = this.useGPU && 
                         avatars.length >= this.threshold &&
                         modifiers.length > 0;
    
    if (shouldUseGPU) {
      return this.computeForcesGPU(avatars, modifiers, params);
    } else {
      return this.computeForcesCPU(avatars, modifiers);
    }
  }
  
  /**
   * Active/désactive le GPU
   */
  toggleGPU(enable) {
    if (enable && !this.gpu) {
      this.initGPU();
    }
    this.useGPU = enable && this.gpu !== null;
    console.log(this.useGPU ? '✅ GPU activé' : '⚠️ GPU désactivé (CPU)');
  }
  
  /**
   * Change le seuil d'utilisation du GPU
   */
  setThreshold(value) {
    this.threshold = value;
    console.log(`🎚️ Seuil GPU défini à ${value} avatars`);
  }
  
  /**
   * Nettoie les ressources
   */
  destroy() {
    if (this.kernel) {
      this.kernel.destroy();
      this.kernel = null;
    }
    if (this.distanceKernel) {
      this.distanceKernel.destroy();
      this.distanceKernel = null;
    }
    if (this.gpu) {
      this.gpu.destroy();
      this.gpu = null;
    }
  }
  
  /**
   * Retourne les statistiques
   */
  getStats() {
    return {
      gpuAvailable: this.gpu !== null,
      gpuEnabled: this.useGPU,
      threshold: this.threshold,
      mode: this.gpu?.mode || 'none',
      lastAvatarCount: this.lastAvatarCount,
      lastModifierCount: this.lastModifierCount
    };
  }
}

// Export pour utilisation
if (typeof module !== 'undefined' && module.exports) {
  module.exports = GPUModifierCompute;
}