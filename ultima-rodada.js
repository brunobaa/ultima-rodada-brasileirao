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

// classificar: transforma o resultado de um cenário na resposta da linha (padrão: o texto "X e Y").
function simular(sit, classificar = textoResposta) {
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
      // jogo com "placar" no JSON (ou --placar) fica fixo; os outros testam todos os placares
      for (const p of rodada[i].placar ? [rodada[i].placar] : placares) { escolha[i] = p; percorrer(i + 1); }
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
    const resposta = classificar(res);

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

// Tipo do resultado (para colorir): quais de vitória / empate / derrota o conjunto tem.
function tipo(margens) {
  const v = [...margens].some(m => m > 0), e = margens.has(0), d = [...margens].some(m => m < 0);
  if (v && e && d) return 'misto';
  if (v && e) return 'naoPerde';
  if (e && d) return 'naoVence';
  if (v && d) return 'naoEmpata';
  return v ? 'vence' : e ? 'empata' : 'perde';
}

// Calcula tudo e devolve os dados prontos para mostrar (em texto ou em imagem).
function montar(sit, classificar) {
  const { porMargem, limite, resumo } = simular(sit, classificar);
  const agrupadas = agrupar(porMargem, sit.ultimaRodada.length);

  // resumo por time: com quais resultados dele está garantido, com quais cai de qualquer jeito
  const verbo = sit.lado === 'cima' ? ['fica fora com certeza', 'garante a vaga'] : ['escapa com certeza', 'cai com certeza'];
  const resumoTimes = [...resumo].map(([nome, porSaldo]) => {
    if (!porSaldo.size) return { nome, texto: 'não joga na rodada' };
    const nunca = [...porSaldo].filter(([, s]) => !s.pega).map(([m]) => m);
    const sempre = [...porSaldo].filter(([, s]) => !s.escapa).map(([m]) => m);
    if (nunca.length === porSaldo.size) return { nome, texto: `${verbo[0]}, com qualquer resultado` };
    const partes = [];
    if (nunca.length) partes.push(`${verbo[0]} se ${rotulo(new Set(nunca), limite)}`);
    if (sempre.length) partes.push(`${verbo[1]} se ${rotulo(new Set(sempre), limite)}`);
    if (!partes.length) partes.push('depende dos outros jogos com qualquer resultado');
    else partes.push('nos outros casos, depende dos outros jogos');
    return { nome, texto: partes.join('; ') };
  });

  // colunas: um time da disputa por coluna, com o resultado do ponto de vista dele
  const colunas = sit.times.map(t => {
    const k = sit.ultimaRodada.findIndex(j => j.mandante === t.nome || j.visitante === t.nome);
    const j = sit.ultimaRodada[k];
    const casa = j && j.mandante === t.nome;
    const adv = j ? (casa ? j.visitante : j.mandante) : null;
    return { nome: t.nome, adv, casa, k, sinal: casa ? 1 : -1, titulo: j ? `${t.nome} (x ${adv}, ${casa ? 'casa' : 'fora'})` : t.nome };
  });
  const doTime = (l, c) => new Set([...l.jogos[c.k]].map(m => m * c.sinal));
  const peso = (l, c) => c.k < 0 ? 0 : Math.max(...doTime(l, c));
  agrupadas.sort((x, y) => {
    for (const c of colunas) { const d = peso(y, c) - peso(x, c); if (d) return d; }
    return 0;
  });

  // quando o saldo não basta (gols pró, cartões...), a resposta depende do placar exato: vira nota
  const notas = [];
  const linhas = agrupadas.map(l => {
    const respostas = [...l.respostas.keys()].sort();
    let nota = null;
    if (respostas.length > 1) {
      nota = notas.length + 1;
      notas.push({ numero: nota, exemplos: respostas.map(r => ({ resposta: r, placar: exemplo(sit, l.respostas.get(r)) })) });
    }
    const celulas = colunas.map(c => c.k < 0 ? { texto: '-', tipo: 'misto' }
      : { texto: rotulo(doTime(l, c), limite), tipo: tipo(doTime(l, c)) });
    return { celulas, respostas, nota };
  });

  const atual = ordenar(sit.times.map(t => ({ ...t, saldo: t.golsPro - t.golsContra })), sit.confrontos ?? []).flat();

  return {
    titulo: sit.titulo ?? 'Última rodada',
    lado: sit.lado ?? 'baixo',
    vagas: sit.vagas,
    quem: sit.lado === 'cima' ? 'Quem fica com as vagas' : 'Quem cai',
    golsMaximos: sit.golsMaximos ?? 6,
    combinacoes: porMargem.size,
    atual, resumo: resumoTimes, colunas, linhas, notas,
  };
}

function relatorio(sit) {
  const d = montar(sit);
  const atual = d.atual.map((t, i) => `${String(i + 1).padStart(2)}. ${t.nome.padEnd(14)} ${String(t.pontos).padStart(3)} pts  ` +
    `${t.vitorias} V  saldo ${t.saldo}  ${t.golsPro} GP  ${t.vermelhos ?? '?'} verm.  ${t.amarelos ?? '?'} amar.`);
  const corpo = d.linhas.map(l => [...l.celulas.map(c => c.texto),
    l.nota ? `${l.respostas.join(' OU ')} (${l.nota})` : l.respostas[0]]);
  const notas = d.notas.map(n => `(${n.numero}) depende do placar exato. Exemplos:\n` +
    n.exemplos.map(e => `    ${e.resposta}: ${e.placar}`).join('\n'));

  return [
    `=== ${d.titulo} ===`,
    '',
    'Situação antes da rodada (só os times da disputa):',
    ...atual,
    '',
    `Vagas em disputa: ${d.vagas} (${d.lado === 'cima' ? 'de cima' : 'de baixo'})`,
    `Placares testados: 0x0 até ${d.golsMaximos}x${d.golsMaximos} em cada jogo ` +
      `(${d.combinacoes} combinações de saldo, ${d.linhas.length} linhas depois de juntar as iguais)`,
    '',
    'Resumo (pelo resultado de cada time):',
    ...d.resumo.map(r => `  ${r.nome}: ${r.texto}`),
    '',
    tabelaTexto([...d.colunas.map(c => c.titulo), d.quem], corpo),
    ...(notas.length ? ['', ...notas] : []),
  ].join('\n');
}

function exemplo(sit, escolha) {
  return sit.ultimaRodada.map((j, k) => `${j.mandante} ${escolha[k][0]}x${escolha[k][1]} ${j.visitante}`).join(', ');
}

// Só um time: lista os resultados em que ele cai (ou fica com a vaga) e os em que escapa.
function relatorioTime(sit, nome) {
  if (!sit.times.some(t => t.nome === nome)) throw new Error(`Time "${nome}" não está em "times" do JSON.`);
  const [pega, escapa] = sit.lado === 'cima' ? ['FICA COM A VAGA', 'FICA FORA'] : ['CAI', 'FICA'];
  const classificar = res => res.certos.includes(nome) ? pega
    : res.empate?.nomes.includes(nome) ? `${pega} OU ${escapa} (${res.empate.semCartoes ? 'cartões; faltam dados' : 'sorteio'})`
    : escapa;
  const d = montar(sit, classificar);

  // cada linha vira "Time resultado · Time resultado", começando pelo próprio time
  // (um jogo entre dois times da disputa aparece uma vez só)
  const jogosVistos = new Set();
  const ordemColunas = [...d.colunas.keys()]
    .sort((a, b) => (d.colunas[b].nome === nome) - (d.colunas[a].nome === nome))
    .filter(i => d.colunas[i].k < 0 || (!jogosVistos.has(d.colunas[i].k) && jogosVistos.add(d.colunas[i].k)));
  const cenario = l => ordemColunas.filter(i => l.celulas[i].texto !== 'qualquer resultado')
    .map(i => `${d.colunas[i].nome} ${l.celulas[i].texto}`).join(' · ');

  const grupos = [
    [pega, l => l.respostas.length === 1 && l.respostas[0] === pega],
    [escapa, l => l.respostas.length === 1 && l.respostas[0] === escapa],
    ['DEPENDE DO PLACAR EXATO OU DO DESEMPATE', l => l.respostas.length > 1 || ![pega, escapa].includes(l.respostas[0])],
  ];
  const saida = [`=== ${nome}: quando ${pega.toLowerCase()} e quando ${escapa.toLowerCase()} ===`, ''];
  saida.push('Resumo: ' + d.resumo.find(r => r.nome === nome).texto, '');
  for (const [titulo, filtro] of grupos) {
    const ls = d.linhas.filter(filtro);
    if (!ls.length) continue;
    saida.push(`${titulo} (${ls.length}):`);
    for (const l of ls) {
      let extra = '';
      if (l.nota) extra = '\n      ex.: ' + d.notas[l.nota - 1].exemplos.map(e => `${e.resposta} com ${e.placar}`).join('\n      ex.: ');
      else if (l.respostas[0] !== pega && l.respostas[0] !== escapa) extra = `  → ${l.respostas[0]}`;
      saida.push(`  - ${cenario(l) || 'qualquer resultado'}${extra}`);
    }
    saida.push('');
  }
  return saida.join('\n').trimEnd();
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const iTime = args.indexOf('--time');
  const time = iTime >= 0 ? args.splice(iTime, 2)[1] : null;
  // --placar "Cruzeiro 1x2 Internacional" (pode repetir): fixa o resultado de um jogo
  const fixos = [];
  for (let i; (i = args.indexOf('--placar')) >= 0;) fixos.push(args.splice(i, 2)[1]);
  const sit = JSON.parse(fs.readFileSync(args[0] ?? 'situacao.json', 'utf8'));
  for (const f of fixos) {
    const m = /^(.+?)\s+(\d+)\s*x\s*(\d+)\s+(.+)$/i.exec(f.trim());
    const jogo = m && sit.ultimaRodada.find(j => j.mandante === m[1] && j.visitante === m[4]);
    if (!jogo) throw new Error(`Placar "${f}" não bate com nenhum jogo (use "Mandante 1x2 Visitante").`);
    jogo.placar = [Number(m[2]), Number(m[3])];
  }
  if (fixos.length) console.log(`Placares fixos: ${fixos.join(', ')}\n`);
  console.log(time ? relatorioTime(sit, time) : relatorio(sit));
}

module.exports = { ordenar, quemFica, textoResposta, confrontoDireto, rotulo, simular, montar, relatorio, relatorioTime };
