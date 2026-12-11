# Cotação de Moedas — integração com API

Aplicação web que **consome uma API REST externa** ([AwesomeAPI de Moedas](https://docs.awesomeapi.com.br/api-de-moedas))
para exibir cotações em tempo real, converter valores entre moedas e mostrar
o gráfico histórico — demonstrando **integração de sistemas**, uma das
habilidades mais pedidas no mercado.

## Como abrir

É só abrir o `index.html` no navegador (precisa de internet para chamar a API).
Se preferir um servidor local:

```bash
python3 -m http.server 8000
# depois acesse http://localhost:8000
```

## O que a aplicação faz

- **Cotações em tempo real** de 8 moedas (USD, EUR, GBP, BTC, ARS, JPY, CAD, AUD)
  em cards e em tabela completa (compra, venda, máxima, mínima e variação)
- **Conversor** entre qualquer par de moedas, com conversão cruzada via BRL
- **Gráfico histórico** de 30 dias (clique num card para trocar a moeda)
- **Atualização automática** a cada minuto + botão de atualizar
- **Indicador de status** da integração (API conectada/indisponível)

## Como a integração foi feita

Toda a comunicação com o sistema externo fica isolada numa **camada de
integração** no `script.js` — se a API mudar, só esse bloco muda:

```js
const API_BASE = "https://economia.awesomeapi.com.br/json";

// GET /last/USD-BRL,EUR-BRL,...  -> cotação atual de todas as moedas
// GET /daily/USD-BRL/30         -> fechamento dos últimos 30 dias
```

Técnicas aplicadas, como num sistema real:

| Técnica | Onde |
| --- | --- |
| `fetch` + `async/await` | Chamadas à API REST |
| Tratamento de erro HTTP | Resposta fora do 2xx vira erro tratado, com alerta na tela |
| Timeout com `AbortController` | Requisição não fica pendurada para sempre |
| Retry com backoff | Tenta de novo antes de desistir |
| Normalização de dados | A API devolve números como string; a app converte na entrada |
| Uma requisição para tudo | Todas as moedas num único `GET /last/...` |
| Cache/refresh periódico | Atualiza a cada 60s (cache da API pública) |
| Formatação localizada | `Intl`/`toLocaleString("pt-BR")` para moeda e datas |

## Estrutura

```
cotacao-moedas/
├── index.html   # Estrutura da página
├── style.css    # Visual (tema escuro, responsivo)
└── script.js    # Integração com a API + renderização + gráfico
```

> Cotações da API pública têm cache de 1 minuto. Projeto de portfólio —
> não use para decisões financeiras.
