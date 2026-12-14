// Keep translation dictionaries complete without fixing their strings to English literals.
export type Copy<T> = T extends string ? string : T extends readonly unknown[] ? { readonly [K in keyof T]: Copy<T[K]> } : { readonly [K in keyof T]: Copy<T[K]> }
