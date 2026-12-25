# human/

Lo que se lee sin saber programar. Es una prueba de dos semanas, hasta el 2027-01-08.

- `estado.json`: lo que no se puede sacar de git ni de GitHub. Una frase por cambio, qué espera tu decisión, qué falta probar y qué sigue.
- `decisiones.md`: lo que ya decidiste y por qué.
- `numeros.ts`: los números del producto (anticipo, días, límites). El código los toma de aquí.

## Ver cómo va

```bash
node scripts/human-status.mjs --out ~/.cache/agent-scratch/coti-estado.html
```

Escribe una página que se abre en el navegador o se muestra en un hilo de T3 Code. No se sube al repo.

## Cómo se llena `estado.json`

- `cambios`: por número de PR, `{ "grupo": "…", "frase": "qué cambia para el contratista o su cliente" }`. Un cambio interno (`test:`, `chore:`, `refactor:`) no necesita frase. Sin frase, la página lo enseña como «falta frase».
- `decisiones`, `sin_probar`, `sigue`: `{ "texto", "detalle", "fecha": "AAAA-MM-DD", "prs": [], "issues": [] }`. Con `prs` o `issues`, el renglón se quita solo cuando todos llegan a producción o se cierran. Sin ellos, se borra a mano.
- `antes_de_publicar`: igual que las de arriba, pero sale junto a la pregunta de publicar. El PR que termina ese trabajo borra el renglón.
- `ramas`: frase de una rama subida que no tiene PR. Con `"sobra": "<commit de la rama>"` deja de contar como trabajo en curso, hasta que reciba un commit nuevo.

## Quitarlo

Borra `human/`, `scripts/human-status.mjs`, `scripts/human-status/` y `tests/unit/human-status.test.ts`, y la línea de `AGENTS.md`. `numeros.ts` es lo único que usa la app: antes de borrarlo, regresa sus valores a `lib/`.
