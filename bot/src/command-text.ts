/** Normalize only the prefix and verb. Preserve user-supplied names and quotes. */
export function commandText(raw: string) {
  if (/^!\s*(?:agua|água|a\u0301gua)$/iu.test(raw.trim())) return "!agua ajuda";
  return raw.trim().replace(/^!\s*(?:agua|água|a\u0301gua)\s+(\S+)/iu, (_, verb: string) => {
    switch (verb.toLowerCase()) {
      case "app": case "link": return "!agua site";
      case "help": return "!agua ajuda";
      case "adicionar": return "!agua criar";
      default: return "!agua " + verb;
    }
  });
}
