#!/usr/bin/env node
// Gera uma imagem (PNG) com todas as possibilidades, no estilo das artes de "Quem vai pra Série B?".
// Usa a biblioteca @napi-rs/canvas (npm install).
//
// Uso: node imagem.js [situacao.json] [saida.png]

const fs = require('fs');
const { createCanvas } = require('@napi-rs/canvas');
const { montar } = require('./ultima-rodada');

const CORES = {
  fundo: '#ece8df', barra: '#2a2a2a', texto: '#1b1b1b', claro: '#ffffff', cinzaTexto: '#5d5a54',
  cabecalho: '#4a4a4a', destaque: '#c8102e',
  vence: '#4fe35a', empata: '#f6a623', perde: '#b3261e', naoPerde: '#2f9cf0', naoVence: '#b47cf2',
  naoEmpata: '#c9c9c9', misto: '#c9c9c9',
};
const TEXTO_CLARO = new Set(['perde']);

const FONTE_TITULO = 'Impact';
const FONTE = 'Bahnschrift';

// quebra um texto em linhas que caibam na largura
function quebrar(ctx, texto, largura) {
  const linhas = [];
  let atual = '';
  for (const palavra of texto.split(' ')) {
    const teste = atual ? `${atual} ${palavra}` : palavra;
    if (ctx.measureText(teste).width <= largura || !atual) atual = teste;
    else { linhas.push(atual); atual = palavra; }
  }
  if (atual) linhas.push(atual);
  return linhas;
}

function caixa(ctx, x, y, w, h, r, cor) {
  ctx.fillStyle = cor;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function textoCentro(ctx, linhas, cx, cy, alturaLinha) {
  const topo = cy - ((linhas.length - 1) * alturaLinha) / 2;
  linhas.forEach((l, i) => ctx.fillText(l, cx, topo + i * alturaLinha));
}

function desenhar(sit) {
  const d = montar(sit);
  const M = 40;                 // margem
  const COL = 200;              // largura de cada coluna de time
  const GAP = 14;
  const RESP = 470;             // coluna "quem cai"
  const largura = M * 2 + d.colunas.length * (COL + GAP) + RESP;

  // mede tudo antes, para saber a altura da imagem
  const medidor = createCanvas(10, 10).getContext('2d');
  medidor.font = `bold 21px ${FONTE}`;
  const linhas = d.linhas.map(l => {
    const celulas = l.celulas.map(c => quebrar(medidor, c.texto.toUpperCase(), COL - 20));
    const resposta = l.nota ? `${l.respostas.join(' OU ')} (nota ${l.nota})` : l.respostas[0];
    medidor.font = `bold ${l.nota ? 19 : 23}px ${FONTE}`;
    const resp = quebrar(medidor, resposta.toUpperCase(), RESP - 50);
    medidor.font = `bold 21px ${FONTE}`;
    const n = Math.max(2, ...celulas.map(c => c.length), resp.length);
    return { l, celulas, resp, altura: 22 + n * 24 };
  });

  medidor.font = `18px ${FONTE}`;
  const notas = d.notas.flatMap(n => [
    { texto: `(${n.numero}) depende do placar exato. Exemplos:`, negrito: true },
    ...n.exemplos.flatMap(e => quebrar(medidor, `• ${e.resposta}: ${e.placar}`, largura - 2 * M - 30)
      .map(t => ({ texto: t, recuo: 24 }))),
  ]);
  medidor.font = `19px ${FONTE}`;
  const resumo = d.resumo.flatMap(r => quebrar(medidor, `${r.nome.toUpperCase()}: ${r.texto}`, largura - 2 * M - 20));

  const ALT_TOPO = 230 + resumo.length * 25 + 20;
  const altura = ALT_TOPO + linhas.reduce((s, x) => s + x.altura + 10, 0) + 40 +
    (notas.length ? 60 + notas.length * 26 : 0) + 50;

  const canvas = createCanvas(largura, altura);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = CORES.fundo;
  ctx.fillRect(0, 0, largura, altura);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // cabeçalho das colunas: "ÚLTIMO JOGO / ADVERSÁRIO (CASA/FORA)" e o nome do time
  d.colunas.forEach((c, i) => {
    const x = M + i * (COL + GAP);
    caixa(ctx, x + 10, 20, COL - 20, 64, 6, CORES.cabecalho);
    ctx.fillStyle = CORES.claro;
    ctx.font = `bold 17px ${FONTE}`;
    textoCentro(ctx, ['ÚLTIMO JOGO', c.adv ? `${c.adv} (${c.casa ? 'CASA' : 'FORA'})`.toUpperCase() : '—'], x + COL / 2, 52, 22);
    ctx.fillStyle = CORES.texto;
    ctx.font = `44px ${FONTE_TITULO}`;
    const nome = c.nome.toUpperCase();
    ctx.font = `${Math.min(44, Math.floor(44 * (COL - 10) / ctx.measureText(nome).width))}px ${FONTE_TITULO}`;
    ctx.fillText(nome, x + COL / 2, 140);
  });

  // título à direita
  const xr = M + d.colunas.length * (COL + GAP);
  caixa(ctx, xr, 20, RESP, 150, 10, CORES.barra);
  ctx.fillStyle = CORES.claro;
  const [t1, t2] = d.lado === 'cima' ? ['QUEM FICA COM', 'AS VAGAS?'] : ['QUEM VAI PRA', 'SÉRIE B?'];
  ctx.font = `60px ${FONTE_TITULO}`;
  textoCentro(ctx, [t1, t2], xr + RESP / 2, 95, 62);

  // resumo por time
  ctx.textAlign = 'left';
  ctx.fillStyle = CORES.cinzaTexto;
  ctx.font = `bold 20px ${FONTE}`;
  ctx.fillText(d.titulo, M + 10, 200);
  ctx.font = `19px ${FONTE}`;
  ctx.fillStyle = CORES.texto;
  resumo.forEach((r, i) => ctx.fillText(r, M + 10, 232 + i * 25));

  // linhas
  let y = ALT_TOPO;
  for (const { l, celulas, resp, altura: h } of linhas) {
    caixa(ctx, M, y, largura - 2 * M, h, 6, CORES.barra);
    l.celulas.forEach((c, i) => {
      const x = M + i * (COL + GAP);
      caixa(ctx, x + 6, y + 6, COL - 12, h - 12, 4, CORES[c.tipo]);
      ctx.fillStyle = TEXTO_CLARO.has(c.tipo) ? CORES.claro : CORES.texto;
      ctx.font = `bold 21px ${FONTE}`;
      ctx.textAlign = 'center';
      textoCentro(ctx, celulas[i], x + COL / 2, y + h / 2 + 1, 24);
    });
    // faixa vermelha e resposta
    const grad = ctx.createLinearGradient(xr, 0, xr + 140, 0);
    grad.addColorStop(0, CORES.destaque);
    grad.addColorStop(1, CORES.barra);
    ctx.fillStyle = grad;
    ctx.fillRect(xr, y + 6, 140, h - 12);
    ctx.fillStyle = CORES.destaque;
    ctx.fillRect(xr, y + 6, 5, h - 12);
    ctx.fillStyle = CORES.claro;
    ctx.font = `bold ${l.nota ? 19 : 23}px ${FONTE}`;
    ctx.textAlign = 'center';
    textoCentro(ctx, resp, xr + RESP / 2, y + h / 2 + 1, l.nota ? 22 : 26);
    y += h + 10;
  }

  // legenda de cores
  y += 10;
  ctx.textAlign = 'left';
  ctx.font = `bold 17px ${FONTE}`;
  let x = M;
  for (const [tipo, nome] of [['vence', 'VENCE'], ['empata', 'EMPATA'], ['perde', 'PERDE'],
    ['naoPerde', 'NÃO PERDE'], ['naoVence', 'NÃO VENCE'], ['misto', 'OUTRAS COMBINAÇÕES']]) {
    caixa(ctx, x, y, 22, 22, 4, CORES[tipo]);
    ctx.fillStyle = CORES.texto;
    ctx.fillText(nome, x + 30, y + 12);
    x += 50 + ctx.measureText(nome).width;
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = CORES.cinzaTexto;
  ctx.font = `16px ${FONTE}`;
  ctx.fillText(`placares de 0x0 a ${d.golsMaximos}x${d.golsMaximos} · ${d.combinacoes} combinações de saldo`, largura - M, y + 12);
  y += 50;

  // notas
  if (notas.length) {
    ctx.textAlign = 'left';
    y += 10;
    for (const n of notas) {
      ctx.fillStyle = n.negrito ? CORES.texto : CORES.cinzaTexto;
      ctx.font = `${n.negrito ? 'bold ' : ''}18px ${FONTE}`;
      ctx.fillText(n.texto, M + (n.recuo ?? 0), y);
      y += 26;
    }
  }
  return canvas.toBuffer('image/png');
}

if (require.main === module) {
  const entrada = process.argv[2] ?? 'situacao.json';
  const saida = process.argv[3] ?? 'quem-cai.png';
  const sit = JSON.parse(fs.readFileSync(entrada, 'utf8'));
  fs.writeFileSync(saida, desenhar(sit));
  console.log(`Imagem salva em ${saida}`);
}

module.exports = { desenhar };
