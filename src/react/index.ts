/*
 * mural-engine/react · la capa fina. React es peerDependency; el core no sabe que existe.
 */
export { MuralEngine, MuralPreset, MuralDoc, MuralCanvas, MuralLanding, type MuralEngineProps, type MuralPresetProps } from './MuralEngine.js';
export { MuralBody, MuralTitle, MuralRow, MuralNode, MuralList, MuralGrid, MuralCell, MuralSplit, MuralSpan } from './components.js';
export { MuralLine, MuralCheck, MuralRefCard, MuralImage, MuralWidget, InlineText, DEFAULT_RENDERERS, rendererFor, type AtomProps } from './kinds.js';
export { useMural, useNode, useInstanceRef, MuralContext, PresetContext, type MuralContextValue } from './context.js';
export { PRESETS, type MuralPresetConfig } from './presets.js';
