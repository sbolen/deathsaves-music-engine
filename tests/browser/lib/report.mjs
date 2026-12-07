const GREEN = "\x1b[32m";
const RED = "\x1b[31m";
const DIM = "\x1b[2m";
const RESET = "\x1b[0m";

export function createReport(engine) {
  const rows = [];
  const colour = process.stdout.isTTY;

  return {
    engine,
    rows,
    get failures() {
      return rows.filter((row) => !row.ok);
    },
    check(name, ok, detail = "") {
      rows.push({ name, ok, detail });
      const tag = ok ? `${GREEN}PASS${RESET}` : `${RED}FAIL${RESET}`;
      const suffix = detail ? `  ${colour ? DIM : ""}— ${detail}${colour ? RESET : ""}` : "";
      console.log(`${tag}  [${engine}] ${name}${suffix}`);
    },
  };
}
