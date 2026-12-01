#!/usr/bin/env node
// Última rodada do Brasileirão: testa todos os placares possíveis dos jogos que faltam
// e mostra quem fica com as vagas (por exemplo, quem cai para a Série B).
//
// Uso: node ultima-rodada.js [situacao.json]

const fs = require('fs');

// ---------- desempate (regras da CBF) ----------
// 1º vitórias, 2º saldo, 3º gols pró, 4º confronto direto (só entre dois clubes),
// 5º menos vermelhos, 6º menos amarelos, 7º sorteio.

// Compara dois times no confronto direto: pontos nos jogos entre eles e, se empatar, saldo nesses jogos.
// Devolve > 0 se "a" fica na frente, < 0 se "b" fica, 0 se continua empatado.
function confrontoDireto(a, b, jogos) {
  let pa = 0, pb = 0, saldo = 0;
  for (const j of jogos) {
    let ga, gb;
    if (j.mandante === a && j.visitante === b) [ga, gb] = j.placar;
    else if (j.mandante === b && j.visitante === a) [gb, ga] = j.placar;
    else continue;
    if (ga > gb) pa += 3; else if (ga < gb) pb += 3; else { pa++; pb++; }
    saldo += ga - gb;
  }
  return (pa - pb) || saldo;
}

// Ordena a tabela. Devolve "níveis": cada nível é uma lista de times; mais de um time
// no mesmo nível significa empate em tudo (iria para o sorteio).
function ordenar(times, jogos) {
  const chave = (x, y) =>
    (y.pontos - x.pontos) || (y.vitorias - x.vitorias) || (y.saldo - x.saldo) || (y.golsPro - x.golsPro);
  // sem número de cartões no JSON, o critério não é aplicado (o empate segue para o aviso)
  const cartoes = (x, y) => ((x.vermelhos - y.vermelhos) || (x.amarelos - y.amarelos)) || 0;

  const lista = [...times].sort(chave);
  const niveis = [];
  for (let i = 0; i < lista.length;) {
    let fim = i + 1;
    while (fim < lista.length && chave(lista[i], lista[fim]) === 0) fim++;
    let grupo = lista.slice(i, fim);
    i = fim;

    if (grupo.length === 2) {
      const d = confrontoDireto(grupo[0].nome, grupo[1].nome, jogos);
      if (d) { niveis.push(d > 0 ? [grupo[0]] : [grupo[1]], d > 0 ? [grupo[1]] : [grupo[0]]); continue; }
    }
    grupo.sort(cartoes);
    for (let k = 0; k < grupo.length;) {
      let f = k + 1;
      while (f < grupo.length && cartoes(grupo[k], grupo[f]) === 0) f++;
      niveis.push(grupo.slice(k, f));
      k = f;
    }
  }
  return niveis;
}

// Quem fica com as vagas de baixo (lado "baixo") ou de cima (lado "cima").
// Devolve { certos: [...], empate: null | { nomes, faltam, semCartoes } }.
function quemFica(niveis, vagas, lado) {
  const ordem = lado === 'cima' ? niveis : [...niveis].reverse();
  const certos = [];
  for (const nivel of ordem) {
    const faltam = vagas - certos.length;
    if (faltam <= 0) break;
    const nomes = nivel.map(t => t.nome).sort();
    if (nomes.length <= faltam) certos.push(...nomes);
    else {
      const semCartoes = nivel.some(t => t.vermelhos == null || t.amarelos == null);
      return { certos: certos.sort(), empate: { nomes, faltam, semCartoes } };
    }
  }
  return { certos: certos.sort(), empate: null };
}

function textoResposta({ certos, empate }) {
  if (!empate) return juntar(certos, 'e');
  const { nomes, faltam, semCartoes } = empate;
  const sorteio = `${faltam === 1 ? 'um' : faltam} entre ${juntar(nomes, 'e')} ` +
    (semCartoes ? '(cartões decidem; faltam dados)' : '(sorteio)');
  return juntar([...certos, sorteio], 'e');
}

function juntar(lista, conectivo) {
  if (lista.length <= 1) return lista.join('');
  return lista.slice(0, -1).join(', ') + ` ${conectivo} ` + lista[lista.length - 1];
}

// ---------- simulação ----------

function simular(sit) {
  const golsMax = sit.golsMaximos ?? 6;   // testa placares de 0x0 até golsMax x golsMax
  const limite = sit.limiteSaldo ?? 5;    // diferenças de 5 ou mais ficam juntas ("por 5+")
  const nomes = new Set(sit.times.map(t => t.nome));
  const rodada = sit.ultimaRodada;

  const placares = [];
  for (let a = 0; a <= golsMax; a++) for (let b = 0; b <= golsMax; b++) placares.push([a, b]);

  // margem (do ponto de vista do mandante) → { resposta → exemplo de placares }
  const porMargem = new Map();
  const escolha = new Array(rodada.length);

  // para o resumo: com cada resultado do próprio time, ele pode ficar com a vaga? pode escapar?
  const jogoDe = new Map();
  rodada.forEach((j, k) => { jogoDe.set(j.mandante, [k, 1]); jogoDe.set(j.visitante, [k, -1]); });
  const resumo = new Map(sit.times.map(t => [t.nome, new Map()]));

  (function percorrer(i) {
    if (i < rodada.length) {
      for (const p of placares) { escolha[i] = p; percorrer(i + 1); }
      return;
    }
    const tabela = new Map(sit.times.map(t => [t.nome, {
      ...t, saldo: t.golsPro - t.golsContra,
    }]));
    const jogos = [...(sit.confrontos ?? [])];
    rodada.forEach((j, k) => {
      const [gm, gv] = escolha[k];
      somar(tabela.get(j.mandante), gm, gv);
      somar(tabela.get(j.visitante), gv, gm);
      if (nomes.has(j.mandante) && nomes.has(j.visitante)) jogos.push({ ...j, placar: [gm, gv] });
    });
    const res = quemFica(ordenar([...tabela.values()], jogos), sit.vagas, sit.lado ?? 'baixo');
    const resposta = textoResposta(res);

    const margens = escolha.map(([a, b]) => Math.max(-limite, Math.min(limite, a - b)));

    for (const [nome, porSaldo] of resumo) {
      if (!jogoDe.has(nome)) continue;
      const [k, sinal] = jogoDe.get(nome);
      const m = margens[k] * sinal;
      const s = porSaldo.get(m) ?? { pega: false, escapa: false };
      const certo = res.certos.includes(nome), talvez = res.empate?.nomes.includes(nome);
      if (certo || talvez) s.pega = true;
      if (!certo) s.escapa = true;
      porSaldo.set(m, s);
    }
    const chave = margens.join(',');
    if (!porMargem.has(chave)) porMargem.set(chave, { margens, respostas: new Map() });
    const r = porMargem.get(chave).respostas;
    if (!r.has(resposta)) r.set(resposta, escolha.map(p => [...p]));
  })(0);

  return { porMargem, limite, resumo };
}

function somar(time, feitos, sofridos) {
  if (!time) return; // adversário fora da disputa: não entra na conta
  time.golsPro += feitos;
  time.golsContra += sofridos;
  time.saldo += feitos - sofridos;
  if (feitos > sofridos) { time.pontos += 3; time.vitorias++; }
  else if (feitos === sofridos) time.pontos++;
}

// ---------- juntar cenários parecidos em linhas ----------
// Cada linha tem, para cada jogo, um conjunto de margens. Duas linhas com a mesma resposta que
// só diferem em um jogo viram uma linha só (ex.: "vence" + "empata" = "não perde").

function agrupar(porMargem, nJogos) {
  let linhas = [...porMargem.values()].map(({ margens, respostas }) => ({
    jogos: margens.map(m => new Set([m])),
    respostas,
    texto: [...respostas.keys()].sort().join(' | '),
  }));
  const chaveSet = s => [...s].sort((a, b) => a - b).join(',');

  for (let mudou = true; mudou;) {
    mudou = false;
    for (let k = 0; k < nJogos; k++) {
      const grupos = new Map();
      for (const l of linhas) {
        const c = l.texto + '#' + l.jogos.map((s, i) => (i === k ? '*' : chaveSet(s))).join('/');
        const g = grupos.get(c);
        if (g) { for (const m of l.jogos[k]) g.jogos[k].add(m); mudou = true; }
        else grupos.set(c, { ...l, jogos: l.jogos.map(s => new Set(s)) });
      }
      linhas = [...grupos.values()];
    }
  }
  return linhas;
}

// ---------- textos ----------

function rotulo(margens, limite) {
  const ms = [...margens].sort((a, b) => a - b);
  if (ms.length === 2 * limite + 1) return 'qualquer resultado';
  const vit = ms.filter(m => m > 0), der = ms.filter(m => m < 0).map(m => -m).sort((a, b) => a - b);
  const emp = ms.includes(0);
  const todas = l => l.length === limite;
  if (todas(vit) && emp && !der.length) return 'não perde';
  if (todas(der) && emp && !vit.length) return 'não vence';
  if (todas(vit) && todas(der) && !emp) return 'não empata';

  const partes = [];
  if (vit.length) partes.push(todas(vit) ? 'vence' : 'vence ' + faixas(vit, limite));
  if (emp) partes.push('empata');
  if (der.length) partes.push(todas(der) ? 'perde' : 'perde ' + faixas(der, limite));
  return juntar(partes, 'ou');
}

function faixas(lista, limite) {
  const pedacos = [];
  for (let i = 0; i < lista.length;) {
    let f = i;
    while (f + 1 < lista.length && lista[f + 1] === lista[f] + 1) f++;
    const a = lista[i], b = lista[f];
    if (b === limite) pedacos.push(`por ${a}+`);
    else if (a === b) pedacos.push(`por ${a}`);
    else pedacos.push(`por ${a} a ${b}`);
    i = f + 1;
  }
  return juntar(pedacos, 'ou');
}

function tabelaTexto(cabecalho, linhas) {
  const larg = cabecalho.map((c, i) => Math.max(c.length, ...linhas.map(l => l[i].length)));
  const fmt = l => l.map((c, i) => c.padEnd(larg[i])).join(' | ').trimEnd();
  return [fmt(cabecalho), larg.map(n => '-'.repeat(n)).join('-+-'), ...linhas.map(fmt)].join('\n');
}

function relatorio(sit) {
  const { porMargem, limite, resumo } = simular(sit);
  const linhas = agrupar(porMargem, sit.ultimaRodada.length);

  // resumo por time: com quais resultados dele está garantido, com quais cai de qualquer jeito
  const verbo = sit.lado === 'cima' ? ['fica fora com certeza', 'garante a vaga'] : ['escapa com certeza', 'cai com certeza'];
  const linhasResumo = [...resumo].map(([nome, porSaldo]) => {
    if (!porSaldo.size) return `  ${nome}: não joga na rodada`;
    const nunca = [...porSaldo].filter(([, s]) => !s.pega).map(([m]) => m);
    const sempre = [...porSaldo].filter(([, s]) => !s.escapa).map(([m]) => m);
    if (nunca.length === porSaldo.size) return `  ${nome}: ${verbo[0]}, com qualquer resultado`;
    const partes = [];
    if (nunca.length) partes.push(`${verbo[0]} se ${rotulo(new Set(nunca), limite)}`);
    if (sempre.length) partes.push(`${verbo[1]} se ${rotulo(new Set(sempre), limite)}`);
    if (!partes.length) partes.push('depende dos outros jogos com qualquer resultado');
    else partes.push('nos outros casos, depende dos outros jogos');
    return `  ${nome}: ${partes.join('; ')}`;
  });

  // colunas: um time da disputa por coluna, com o resultado do ponto de vista dele
  const colunas = sit.times.map(t => {
    const k = sit.ultimaRodada.findIndex(j => j.mandante === t.nome || j.visitante === t.nome);
    const j = sit.ultimaRodada[k];
    const casa = j && j.mandante === t.nome;
    const adv = j ? (casa ? j.visitante : j.mandante) : null;
    return { nome: t.nome, k, sinal: casa ? 1 : -1, titulo: j ? `${t.nome} (x ${adv}, ${casa ? 'casa' : 'fora'})` : t.nome };
  });
  const celula = (l, c) => c.k < 0 ? '-' : rotulo(new Set([...l.jogos[c.k]].map(m => m * c.sinal)), limite);
  const peso = (l, c) => c.k < 0 ? 0 : Math.max(...[...l.jogos[c.k]].map(m => m * c.sinal));
  linhas.sort((x, y) => {
    for (const c of colunas) { const d = peso(y, c) - peso(x, c); if (d) return d; }
    return 0;
  });

  const quem = sit.lado === 'cima' ? 'Quem fica com as vagas' : 'Quem cai';
  // quando o saldo não basta (gols pró, cartões...), a resposta depende do placar exato: vira nota
  const notas = [];
  const corpo = linhas.map(l => {
    const r = [...l.respostas.keys()].sort();
    if (r.length === 1) return [...colunas.map(c => celula(l, c)), r[0]];
    notas.push(`(${notas.length + 1}) depende do placar exato. Exemplos:\n` +
      r.map(x => `    ${x}: ${exemplo(sit, l.respostas.get(x))}`).join('\n'));
    return [...colunas.map(c => celula(l, c)), `${r.join(' OU ')} (${notas.length})`];
  });

  const atual = ordenar(sit.times.map(t => ({ ...t, saldo: t.golsPro - t.golsContra })), sit.confrontos ?? [])
    .flat().map((t, i) => `${String(i + 1).padStart(2)}. ${t.nome.padEnd(14)} ${String(t.pontos).padStart(3)} pts  ` +
      `${t.vitorias} V  saldo ${t.golsPro - t.golsContra}  ${t.golsPro} GP  ` +
      `${t.vermelhos ?? '?'} verm.  ${t.amarelos ?? '?'} amar.`);

  return [
    `=== ${sit.titulo ?? 'Última rodada'} ===`,
    '',
    'Situação antes da rodada (só os times da disputa):',
    ...atual,
    '',
    `Vagas em disputa: ${sit.vagas} (${sit.lado === 'cima' ? 'de cima' : 'de baixo'})`,
    `Placares testados: 0x0 até ${sit.golsMaximos ?? 6}x${sit.golsMaximos ?? 6} em cada jogo ` +
      `(${porMargem.size} combinações de saldo, ${linhas.length} linhas depois de juntar as iguais)`,
    '',
    'Resumo (pelo resultado de cada time):',
    ...linhasResumo,
    '',
    tabelaTexto([...colunas.map(c => c.titulo), quem], corpo),
    ...(notas.length ? ['', ...notas] : []),
  ].join('\n');
}

function exemplo(sit, escolha) {
  return sit.ultimaRodada.map((j, k) => `${j.mandante} ${escolha[k][0]}x${escolha[k][1]} ${j.visitante}`).join(', ');
}

if (require.main === module) {
  const arquivo = process.argv[2] ?? 'situacao.json';
  const sit = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  console.log(relatorio(sit));
}

module.exports = { ordenar, quemFica, textoResposta, confrontoDireto, rotulo, simular, relatorio };
