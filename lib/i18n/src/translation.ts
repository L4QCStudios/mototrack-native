export type MessageParameters = Readonly<Record<string, string | number | null | undefined>>;
export type Catalog = Readonly<Record<string, string>>;
/** Only named substitutions are supported. Translations never execute code or HTML. */
export function interpolate(message: string, parameters: MessageParameters = {}): string {
  return message.replace(/\{([A-Za-z]\w*)\}/g, (token, name: string) =>
    Object.prototype.hasOwnProperty.call(parameters, name) && parameters[name] != null ? String(parameters[name]) : token);
}
export function translateFromCatalog(catalog: Catalog, message: string, parameters: MessageParameters = {}): string {
  const translated = Object.prototype.hasOwnProperty.call(catalog, message) ? catalog[message] : undefined;
  return interpolate(typeof translated === 'string' ? translated : message, parameters);
}
