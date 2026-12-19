/** Extensiones RAW que LibRaw sabe leer. */
export const RAW_EXT = /\.(cr2|cr3|crw|nef|nrw|arw|srf|sr2|dng|raf|orf|rw2|rwl|pef|srw|x3f|3fr|fff|erf|mrw|kdc|dcr|iiq|mef|mos|raw)$/i;
export const RAW_ACCEPT = ".cr2,.cr3,.nef,.nrw,.arw,.dng,.raf,.orf,.rw2,.pef,.srw,.x3f,.3fr,.erf,.mrw,.kdc,.dcr,.iiq,.raw";
export const RAW_EXTENSIONS = RAW_ACCEPT.replace(/\./g, "").split(",");
export const isRawFile = (f: { name: string }) => RAW_EXT.test(f.name);

