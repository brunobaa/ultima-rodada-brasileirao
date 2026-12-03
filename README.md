# Última rodada do Brasileirão

Calcula **todas as possibilidades** da última rodada e mostra quem fica com as vagas em disputa
(por exemplo, quem cai para a Série B), no estilo daquelas artes de "Quem vai pra Série B?".

![Quem vai pra Série B?](quem-cai.png)

```
node ultima-rodada.js                         # relatório em texto (usa situacao.json)
node ultima-rodada.js outro.json              # usa outro arquivo
node ultima-rodada.js --time Internacional    # só um time: quando ele cai e quando fica
node ultima-rodada.js --placar "Cruzeiro 1x2 Internacional"   # fixa um placar e testa só o resto
npm install && node imagem.js                 # gera a imagem quem-cai.png
node --test teste.js                          # testes dos desempates
```

O cálculo e o texto usam só Node.js. A imagem usa a biblioteca
[@napi-rs/canvas](https://www.npmjs.com/package/@napi-rs/canvas) e as fontes Impact e Bahnschrift do Windows.

## Como funciona

1. Testa todo placar de 0x0 até 6x6 em cada jogo da rodada (com 3 jogos são ~118 mil cenários).
2. Monta a tabela final de cada cenário usando os critérios da CBF.
3. Agrupa os cenários pelo saldo de cada jogo (diferenças de 5 ou mais ficam juntas, "por 5+")
   e junta linhas que dão no mesmo resultado ("vence" + "empata" vira "não perde").
4. Se o saldo não basta (gols pró, cartões), a linha mostra as opções e uma nota com placares de exemplo.

## Critérios de desempate

| Ordem | Critério | Como o programa aplica |
|---|---|---|
| 1º | Vitórias | mais vitórias |
| 2º | Saldo de gols | maior saldo |
| 3º | Gols pró | mais gols marcados |
| 4º | Confronto direto | só com **dois** clubes empatados: pontos nos jogos entre eles, depois saldo nesses jogos (inclui o jogo da última rodada, se for entre eles) |
| 5º | Cartões vermelhos | menos expulsões |
| 6º | Cartões amarelos | menos amarelos |
| 7º | Sorteio | avisa que iria para o sorteio |

Os cartões usados são os de antes da rodada (não dá para prever os da última rodada).

## O arquivo `situacao.json`

O que vem no repositório é a situação **real do Brasileirão 2026 antes da 38ª rodada** (Mirassol,
Botafogo, Internacional, Grêmio e Corinthians brigando contra as duas últimas vagas do Z4).
Os cartões não foram encontrados: sem eles, quando um empate chega nesse critério, o programa
avisa "cartões decidem; faltam dados" em vez de sortear. O relatório começa com um resumo
por time (com quais resultados ele escapa ou cai com certeza) e depois mostra a tabela completa.

Formato:

```json
{
  "titulo": "Quem vai pra Série B?",
  "vagas": 2,               // quantos destes times ficam com a vaga
  "lado": "baixo",          // "baixo" = rebaixamento, "cima" = título, G4...
  "golsMaximos": 6,         // placares testados: 0x0 até 6x6
  "limiteSaldo": 5,         // diferenças a partir disso viram "por 5+"
  "times": [
    { "nome": "Mirassol", "pontos": 42, "vitorias": 11, "golsPro": 44, "golsContra": 48,
      "vermelhos": 3, "amarelos": 95 }
  ],
  "confrontos": [           // jogos já disputados entre os times da disputa
    { "mandante": "Mirassol", "visitante": "Grêmio", "placar": [2, 1] }
  ],
  "ultimaRodada": [         // adversário de fora da disputa entra só pelo nome
    { "mandante": "Grêmio", "visitante": "Mirassol" },
    { "mandante": "Santos", "visitante": "Botafogo" }
  ]
}
```

(O JSON de verdade não aceita os comentários `//`; eles estão aí só para explicar.)

Coloque em `times` apenas os clubes que ainda brigam pelas vagas. Cada jogo a mais na rodada
multiplica o tempo por 49; com 5 ou mais jogos, diminua `golsMaximos` para 4 ou 5.
