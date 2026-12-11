export function databaseError(cause: unknown): Error {
  return new Error('Não foi possível acessar o banco de dados. Verifique a conexão e suas permissões.', { cause });
}
