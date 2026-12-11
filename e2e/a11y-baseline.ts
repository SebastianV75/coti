/**
 * Violaciones de accesibilidad (serias o críticas) ya conocidas. Clave: `<página>:<regla de axe>`,
 * valor: selectores de axe afectados. Mientras estén aquí no rompen la suite; cualquier violación
 * nueva sí. El agente de UI las arregla y borra la entrada.
 */
export const A11Y_BASELINE: Record<string, string[]> = {};
