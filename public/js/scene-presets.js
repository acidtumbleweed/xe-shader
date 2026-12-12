// Scenes to start from in the Scene tab. Each is the JSON the tab shows: change any of it and Build.

export const SCENE_PRESETS = [
  {
    name: 'Sunset sea',
    scene: {
      camera: { position: [0, 2.2, 11], target: [0, 1.6, 0], fov: 55 },
      sky: { top: '#6a4aa8', horizon: '#e898b0', glow: '#fff0dc', clouds: { amount: 0.75, scale: 1.2, color: '#ffc8d8', shade: '#9a5aa8' } },
      sun: { azimuth: 10, elevation: 6, color: '#ffe8d0', size: 1.5, strength: 1.3 },
      haze: { density: 0.012 },
      ground: { enabled: false },
      water: { enabled: true, height: 0, color: '#6a4a70', reflect: 0.45, waves: 0.25, speed: 1 },
      objects: [
        { name: 'Striped cone', shape: 'cone', radius: 0.8, height: 2.2, position: [-4, 1.1, -2], material: { pattern: 'spiral', scale: 6, color: '#ff4a5a', color2: '#ffffff', shine: 24 } },
        { name: 'Candy column', shape: 'cylinder', radius: 0.9, height: 4.5, position: [0.5, 1.2, 0], rotation: [0, 0, -14], material: { pattern: 'spiral', scale: 1.6, color: '#ffa030', color2: '#80a8d8', reflect: 0.15, shine: 64 } },
        { name: 'Gold box', shape: 'box', size: [2.2, 2.2, 2.2], round: 0.05, position: [-5, 5.2, -3], rotation: [15, 30, 0], spin: 12, material: { color: '#e8c820', reflect: 0.25, shine: 48 } },
        { name: 'Green gem', shape: 'octahedron', radius: 1, position: [4, 4.2, -2], rotation: [0, 20, 10], spin: -20, material: { pattern: 'marble', scale: 1.5, color: '#2a5a2a', color2: '#8ae07a', reflect: 0.2, shine: 96 } },
        { name: 'Chrome ball', shape: 'sphere', radius: 1.3, position: [7.5, 2.6, -1], material: { color: '#c8a8d8', reflect: 0.85, shine: 128 } },
      ],
      quality: { steps: 120, bounces: 3, shadows: true, distance: 120 },
    },
  },
  {
    name: 'Vaporwave chessboard',
    scene: {
      camera: { position: [0, 2, 10], target: [0, 2.2, 0], fov: 55 },
      sky: { top: '#5a3aa8', horizon: '#ff9a50', glow: '#a0ffc8', clouds: { amount: 0, scale: 1, color: '#ffffff', shade: '#ffffff' } },
      sun: { azimuth: -20, elevation: 35, color: '#ffffff', size: 0, strength: 1.1 },
      haze: { density: 0.015, color: '#c0a0e0' },
      ground: { enabled: true, height: 0, material: { pattern: 'checker', scale: 0.5, color: '#ff40d0', color2: '#f8f0ff', reflect: 0.35, shine: 96 } },
      objects: [
        { name: 'Portal', shape: 'torus', radius: 3, thickness: 0.45, position: [0, 3, 0], rotation: [90, 0, 0], material: { pattern: 'marble', scale: 1.2, color: '#a040c0', color2: '#f0c0ff', reflect: 0.3, shine: 80, bump: 0.3 } },
        { name: 'Column', shape: 'cylinder', radius: 0.35, height: 2, position: [0, 1, -4], material: { pattern: 'marble', scale: 2, color: '#808080', color2: '#d0d0d0', shine: 16 } },
        { name: 'Bust', shape: 'sphere', radius: 0.5, position: [0, 2.5, -4], material: { pattern: 'marble', scale: 2, color: '#909090', color2: '#e0e0e0', shine: 16 } },
        { name: 'Planet', shape: 'sphere', radius: 2.5, position: [8, 9, -12], material: { pattern: 'stripes', scale: 1.5, color: '#4a3020', color2: '#8a6040', bump: 0.2 } },
        { name: 'Eye', shape: 'sphere', radius: 1.4, position: [-6, 8, -8], material: { pattern: 'rings', scale: 0.6, color: '#e8e0f0', color2: '#8040a0', shine: 64 } },
      ],
      quality: { steps: 120, bounces: 2, shadows: true, distance: 120 },
    },
  },
  {
    name: 'Desert noon',
    scene: {
      camera: { position: [0, 1.8, 9], target: [0, 1.2, 0], fov: 50 },
      sky: { top: '#2a5aa8', horizon: '#c8d8f0', glow: '#ffffff', clouds: { amount: 0.35, scale: 0.8, color: '#ffffff', shade: '#a0b0c8' } },
      sun: { azimuth: 140, elevation: 55, color: '#fff8e8', size: 1, strength: 1.6 },
      haze: { density: 0.01 },
      ground: { enabled: true, height: 0, material: { pattern: 'clouds', scale: 0.4, color: '#d8b080', color2: '#b08050', bump: 0.4 } },
      objects: [
        { name: 'Pyramid', shape: 'pyramid', size: 6, height: 4, position: [-3, 0, -10], material: { pattern: 'noise', scale: 2, color: '#e0c090', color2: '#c0a070', bump: 0.3 } },
        { name: 'Obelisk', shape: 'box', size: [0.6, 4, 0.6], position: [2.5, 2, -3], material: { pattern: 'marble', scale: 1, color: '#303040', color2: '#606878', reflect: 0.2, shine: 64 } },
        { name: 'Glass ball', shape: 'sphere', radius: 0.8, position: [0, 0.8, 1], material: { color: '#a0d0ff', reflect: 0.7, shine: 128 } },
      ],
      quality: { steps: 120, bounces: 2, shadows: true, distance: 150 },
    },
  },
  {
    name: 'Mountain lake',
    scene: {
      camera: { position: [0, 2.2, 12], target: [0, 2, 0], fov: 55 },
      sky: { top: '#3a6ab8', horizon: '#d8e4f0', glow: '#fff4dc', clouds: { amount: 0.45, scale: 0.9, color: '#ffffff', shade: '#8a98b0' } },
      sun: { azimuth: 150, elevation: 24, color: '#fff2dc', size: 1, strength: 1.5 },
      haze: { density: 0.005, color: '#b8c8dc' },
      ground: { enabled: true, height: -0.3, material: { color: '#5a6a4a', color2: '#3a4a30', pattern: 'noise', scale: 0.4 } },
      water: { enabled: true, height: 0, color: '#1e3a4a', reflect: 0.6, waves: 0.15, speed: 0.6 },
      quality: { steps: 220, bounces: 2, shadows: true, distance: 120 },
      objects: [
        { name: 'Peaks', shape: 'terrain', size: 14, height: 6, roughness: 0.48, seed: 3, position: [0, -0.4, -14], material: { pattern: 'altitude', color: '#6e6258', color2: '#3e6a32', scale: 1 } },
        { name: 'Hill', shape: 'terrain', size: 6, height: 2.2, roughness: 0.45, seed: 9, position: [-7, -0.3, -3], material: { pattern: 'altitude', color: '#6a5e50', color2: '#4a7a3a', scale: 1 } },
        { name: 'Marker', shape: 'octahedron', radius: 0.6, position: [3, 1.4, 2], spin: 30, material: { color: '#ffd040', reflect: 0.4, shine: 96 } },
      ],
    },
  },
  {
    name: 'Ice castle',
    scene: {
      camera: { position: [16, 5, 34], target: [0, 4.5, -8], fov: 40 },
      sky: { top: '#3a5c9a', horizon: '#dce8f4', glow: '#fff6e8', clouds: { amount: 0.4, scale: 0.9, color: '#ffffff', shade: '#9aaac4' } },
      sun: { azimuth: 70, elevation: 14, color: '#fff0dc', size: 1, strength: 1.6 },
      haze: { density: 0.003, color: '#c8d6e8' },
      ground: { enabled: false },
      water: { enabled: true, height: 0, color: '#1a3048', reflect: 0.55, waves: 0.25, speed: 0.6 },
      quality: { steps: 220, bounces: 2, shadows: true, distance: 120 },
      objects: [
        { name: 'Cliffs', shape: 'terrain', style: 'coast', size: 18, height: 4, roughness: 0.5, seed: 4, position: [0, -0.5, -6], material: { pattern: 'snow', color: '#56606e', color2: '#f2f6ff', scale: 0.6, bump: 0.35 } },
        { name: 'Keep', shape: 'box', size: [4, 3, 4], position: [0, 5, -10], material: { pattern: 'stone', color: '#b8cce0', color2: '#7890a8', scale: 1, shine: 48 } },
        { name: 'Notches front-back', shape: 'box', size: [0.45, 0.6, 5], position: [0, 6.5, -10], op: 'cut', repeat: { count: [5, 1, 1], spacing: [0.85, 1, 1] }, material: { color: '#b8cce0' } },
        { name: 'Notches sides', shape: 'box', size: [5, 0.6, 0.45], position: [0, 6.5, -10], op: 'cut', repeat: { count: [1, 1, 5], spacing: [1, 1, 0.85] }, material: { color: '#b8cce0' } },
        { name: 'Gate', shape: 'box', size: [1.1, 1.8, 2], round: 0.3, position: [0, 4.3, -8], op: 'cut', material: { color: '#b8cce0' } },
        { name: 'Towers', shape: 'cylinder', radius: 0.75, height: 5, position: [0, 6, -10], rotation: [0, 45, 0], ring: { count: 4, radius: 2.83 }, material: { pattern: 'stone', color: '#c4d6ea', color2: '#7890a8', scale: 1, shine: 48 } },
        { name: 'Roofs', shape: 'cone', radius: 1.05, height: 2.2, position: [0, 9.6, -10], rotation: [0, 45, 0], ring: { count: 4, radius: 2.83 }, material: { pattern: 'ice', color: '#a8d8ff', color2: '#4a88c0', scale: 1.5, reflect: 0.35, shine: 160, glow: 0.1 } },
        { name: 'Spire', shape: 'cylinder', radius: 0.55, height: 5, position: [0, 8, -10], material: { pattern: 'stone', color: '#c4d6ea', color2: '#7890a8', scale: 1 } },
        { name: 'Spire roof', shape: 'cone', radius: 0.8, height: 2.8, position: [0, 11.9, -10], material: { pattern: 'ice', color: '#a8d8ff', color2: '#4a88c0', scale: 1.5, reflect: 0.35, shine: 160, glow: 0.1 } },
        { name: 'Icicles', shape: 'cone', radius: 0.12, height: 0.7, rotation: [180, 0, 0], position: [0, 6.0, -7.95], repeat: { count: [9, 1, 1], spacing: [0.42, 1, 1] }, material: { pattern: 'ice', color: '#d8f0ff', color2: '#80b8e0', reflect: 0.4, shine: 200 } },
      ],
    },
  },
  {
    name: 'Mandelbulb',
    scene: {
      camera: { position: [0, 3.2, 9.5], target: [0, 1.8, 0], fov: 40 },
      sky: { top: '#05060f', horizon: '#2a1640', glow: '#ff7a4a', clouds: { amount: 0.15, scale: 1.2, color: '#5a3a7a', shade: '#140a20' } },
      sun: { azimuth: 60, elevation: 25, color: '#ffe0c0', size: 0.6, strength: 1.8 },
      haze: { density: 0.01, color: '#1a1030' },
      ground: { enabled: false },
      water: { enabled: true, height: 0, color: '#0a0818', reflect: 0.8, waves: 0.08, speed: 0.4 },
      quality: { steps: 260, bounces: 2, shadows: true, distance: 80 },
      objects: [
        { name: 'Bulb', shape: 'mandelbulb', size: 2.8, power: 8, iterations: 8, position: [0, 1.9, 0], spin: 8, material: { pattern: 'marble', color: '#ffc890', color2: '#8a50d0', scale: 0.8, reflect: 0.3, shine: 96, glow: 0.05 } },
      ],
    },
  },
  {
    name: 'Mandelbrot (2D)',
    scene: { flat: { type: 'mandelbrot', center: [-0.65, 0], zoom: 1.1, iterations: 400, inside: '#05030a', color1: '#0b1d5a', color2: '#ffa630', color3: '#fff8e8', bands: 2, speed: 0.3 } },
  },
  {
    name: 'Julia (2D)',
    scene: { flat: { type: 'julia', center: [0, 0], zoom: 0.9, iterations: 300, julia: [-0.70176, -0.3842], inside: '#100018', color1: '#2a0a4a', color2: '#ff4a8a', color3: '#c0f0ff', bands: 1.5, speed: 0.5 } },
  },
];
