![Chute Certo — Jogo de adivinhação](.github/banner.png)

# Chute Certo — Jogo de adivinhação

[![Testes](https://github.com/CodeWhispering/number-guessing-game/actions/workflows/testes.yml/badge.svg)](https://github.com/CodeWhispering/number-guessing-game/actions/workflows/testes.yml)

Jogo de adivinhação em **dois modos**: você tenta descobrir o número do computador com dicas de direção e "temperatura", ou **o computador descobre o seu** usando busca binária, e percebe quando suas respostas se contradizem.

![Chute Certo — desktop](screenshots/desktop.png)

## O problema

O "adivinhe o número" é um exercício clássico de lógica, mas quase sempre aparece como um `prompt()` com "maior" ou "menor". Este projeto usa o mesmo tema para mostrar:

- **regras de jogo como funções puras** e testáveis;
- validação cuidadosa de entrada (sem gastar tentativas à toa);
- visualização do raciocínio (a reta numérica com o intervalo ainda possível);
- o algoritmo de **busca binária**, com a prova nos testes de que ele sempre cabe no limite teórico.

## Funcionalidades

### Você adivinha
- 4 dificuldades: Fácil (1–50), Normal (1–100), Difícil (1–1.000) e Expert (1–10.000)
- Dica de direção (▲ maior / ▼ menor) e de **temperatura** (de *congelando* a *pelando*), proporcional ao tamanho do intervalo
- **Reta numérica** com a faixa onde o número ainda pode estar e a marca de cada palpite
- Aviso quando o palpite está fora da faixa já descartada pelas dicas
- Entradas inválidas, fora do intervalo ou repetidas **não gastam tentativa**
- Tentativas restantes, pontuação e **recordes por dificuldade** (menos tentativas; desempate por tempo)
- Número sorteado com `crypto.getRandomValues`, sem viés

### O computador adivinha
- Você escolhe o intervalo (até 1 bilhão de números) e pensa em um número
- O computador mostra quantos palpites vai precisar **no máximo** antes de começar
- **Detecção de contradição**: se nenhum número satisfaz todas as respostas, ele avisa
- **Desfazer** a última resposta, inclusive depois de uma contradição
- Registro de cada palpite e resposta

### Geral
- Atalhos: **Enter** chuta, **N** começa nova partida quando a atual termina
- Acessível (abas e grupo de dificuldade com ARIA, `aria-live` no retorno) e responsivo

## Tecnologias

- **JavaScript (ES Modules)**, sem framework
- **Vite** e **Vitest**
- Web Crypto API e Storage API
- HTML5 e CSS3

## A matemática

Com busca binária, cada resposta corta o intervalo possível pela metade. Para um intervalo com **N** números, o pior caso é:

```
palpites = ⌈log₂(N + 1)⌉
```

| Dificuldade | Números | Pior caso da busca binária | Tentativas no jogo |
|---|---|---|---|
| Fácil | 50 | 6 | 10 |
| Normal | 100 | 7 | 7 |
| Difícil | 1.000 | 10 | 10 |
| Expert | 10.000 | 14 | 14 |

No Normal, Difícil e Expert, você tem **exatamente** as tentativas que a estratégia ótima precisa: quem chuta sempre no meio da faixa clara sempre vence.

## Estrutura

```
number-guessing-game/
├── index.html
├── public/favicon.svg
├── src/
│   ├── game.js    # Regras dos dois modos, temperatura, pontuação, recordes e busca binária (puro)
│   ├── main.js    # Interface
│   └── style.css
├── tests/
└── screenshots/
```

## Instalação

> **No Windows:** dois cliques em `iniciar.bat` instalam as dependências (só na primeira vez) e abrem o projeto.

Requisitos: **Node.js 20+** e npm.

```bash
git clone https://github.com/CodeWhispering/number-guessing-game.git
cd number-guessing-game
npm install
```

## Execução

```bash
npm run dev       # http://localhost:5173
npm run build
npm run preview
```

## Testes

```bash
npm test
```

Destaques:

- **Busca binária exaustiva**: o modo "computador adivinha" é jogado para **todos** os números de 1 a 100 (e para os extremos de 1–10.000), e nenhum precisa de mais palpites que o limite teórico
- Contradições detectadas e desfeitas
- Validação: vazio, texto, decimal, fora do intervalo e repetido não gastam tentativa
- Estreitamento correto do intervalo, vitória, derrota, temperatura relativa ao intervalo, pontuação e recordes
- Cada dificuldade dá tentativas suficientes para a estratégia ótima

O teste de interface no navegador joga partidas inteiras usando busca binária guiada pelas dicas da tela, nos dois modos.

## Capturas de tela

| Computador adivinha | Derrota | Mobile |
|---|---|---|
| ![Computador](screenshots/computer.png) | ![Derrota](screenshots/lost.png) | ![Mobile](screenshots/mobile.png) |

## Licença

MIT
