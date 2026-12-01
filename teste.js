// Testes dos critérios de desempate. Rodar: node --test teste.js
const test = require('node:test');
const assert = require('node:assert');
const { ordenar, quemFica, textoResposta, rotulo } = require('./ultima-rodada');

const time = (nome, extra = {}) => ({
  nome, pontos: 40, vitorias: 10, saldo: 0, golsPro: 40, vermelhos: 2, amarelos: 80, ...extra,
});
const nomes = niveis => niveis.map(n => n.map(t => t.nome).join('/'));

test('pontos vêm antes de tudo', () => {
  assert.deepStrictEqual(nomes(ordenar([time('A'), time('B', { pontos: 41 })], [])), ['B', 'A']);
});

test('vitórias, saldo e gols pró, nessa ordem', () => {
  const r = ordenar([
    time('A', { saldo: 9, golsPro: 90 }),
    time('B', { vitorias: 11 }),
    time('C', { saldo: 1 }),
    time('D', { golsPro: 41 }),
  ], []);
  assert.deepStrictEqual(nomes(r), ['B', 'A', 'C', 'D']);
});

test('confronto direto decide entre dois clubes', () => {
  const jogos = [{ mandante: 'A', visitante: 'B', placar: [0, 1] }];
  assert.deepStrictEqual(nomes(ordenar([time('A'), time('B', { vermelhos: 9 })], jogos)), ['B', 'A']);
});

test('confronto direto não vale com três empatados: vai para os cartões', () => {
  const jogos = [{ mandante: 'A', visitante: 'B', placar: [0, 1] }];
  const r = ordenar([time('A', { vermelhos: 1 }), time('B', { vermelhos: 3 }), time('C', { amarelos: 70 })], jogos);
  assert.deepStrictEqual(nomes(r), ['A', 'C', 'B']);
});

test('vermelhos antes de amarelos', () => {
  const r = ordenar([time('A', { vermelhos: 3, amarelos: 10 }), time('B', { amarelos: 99 })], []);
  assert.deepStrictEqual(nomes(r), ['B', 'A']);
});

test('empate em tudo vai para o sorteio', () => {
  const niveis = ordenar([time('A', { pontos: 50 }), time('B'), time('C')], []);
  assert.deepStrictEqual(nomes(niveis), ['A', 'B/C']);
  assert.strictEqual(textoResposta(quemFica(niveis, 1, 'baixo')), 'um entre B e C (sorteio)');
  assert.strictEqual(textoResposta(quemFica(niveis, 2, 'baixo')), 'B e C');
});

test('sem cartões no JSON, avisa em vez de sortear', () => {
  const sem = n => ({ ...time(n), vermelhos: undefined, amarelos: undefined });
  const niveis = ordenar([sem('A'), sem('B'), sem('C')], []);
  assert.strictEqual(textoResposta(quemFica(niveis, 1, 'baixo')), 'um entre A, B e C (cartões decidem; faltam dados)');
});

test('rótulos dos resultados', () => {
  assert.strictEqual(rotulo(new Set([1, 2, 3, 4, 5, 0]), 5), 'não perde');
  assert.strictEqual(rotulo(new Set([-1, -2, -3, -4]), 5), 'perde por 1 a 4');
  assert.strictEqual(rotulo(new Set([-5]), 5), 'perde por 5+');
  assert.strictEqual(rotulo(new Set([-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]), 5), 'qualquer resultado');
});
