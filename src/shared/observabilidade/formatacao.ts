/** Formatação usada nas mensagens de log (pt-BR). */
export function reais(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function idCurto(id: string): string {
  return id.slice(0, 8);
}

/** Hora local HH:MM (o professor lê o horário do próprio relógio, não UTC). */
export function horaMinuto(data: Date): string {
  return data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: false });
}

/** Hora local HH:MM:SS.mmm. */
export function horaCompleta(data: Date): string {
  const hms = data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  return `${hms}.${String(data.getMilliseconds()).padStart(3, '0')}`;
}
