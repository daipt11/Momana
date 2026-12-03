export class SkillsError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = "SkillsError";
    this.code = code;
    this.status = status;
  }
}
