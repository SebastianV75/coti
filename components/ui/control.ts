/*
 * Aspecto común de Input, Textarea y NativeSelect. Letra de 16 px para que el
 * celular no haga zoom. Alto y relleno los pone cada campo.
 */
export const controlClass =
  "w-full rounded-xl border border-input bg-card text-base text-foreground inset-shadow-well transition-[border-color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20"
