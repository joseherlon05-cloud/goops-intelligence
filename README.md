# GoOps Intelligence

Central de decisão para pedidos de e-commerce com exceções operacionais: atraso, extravio, avaria, item faltante, falha de personalização e outras. O sistema recalcula o prazo de cada pedido, estima o risco em reais, monta a fila do dia dentro da capacidade da equipe e tem um agente de IA que investiga pedidos e registra o plano de tratamento.

> **Dados.** Este repositório não contém os arquivos, o enunciado nem os parâmetros de negócio do desafio. A versão pública abre com uma base **fictícia**, gerada por código, com parâmetros também inventados. Quem tem os arquivos originais pode carregá-los pela interface; a leitura acontece no navegador.

## O problema

Uma equipe com capacidade fixa trata exceções por ordem de chegada. Isso ignora quanto cada pedido tem em risco, gasta tratativas com casos que não precisam de uma pessoa e esconde problemas que deveriam ser corrigidos na origem.

## O que o sistema faz

| Tela | Conteúdo |
| --- | --- |
| **Visão geral** | Comparação das tratativas do dia entre FIFO e fila priorizada, indicadores, evolução e principais causas |
| **Fila inteligente** | Tabela com busca, filtros, ordenação, exportação em CSV e motivo de cada posição |
| **Pedido** | Dados, linha do tempo, cálculo financeiro aberto, recomendação, investigação do agente e acompanhamento do plano |
| **Agente de IA** | Conversa com uso de ferramentas visível, e tratamento dos próximos pedidos da fila em sequência |
| **Inteligência operacional** | Causas recorrentes, o que é estrutural e o que é caso a caso, transportadoras, clientes e qualidade dos dados |
| **Simulação e método** | Quatro ordens de atendimento comparadas, cenários de economia, pesos ajustáveis e fórmulas |

Todo valor financeiro traz sua natureza: **observado**, **estimado**, **risco** ou **simulado**.

## Metodologia

### Limpeza antes de priorizar

1. **Prazo refeito em dias úteis**: dias de separação + SLA da rota, descontando feriados. O atraso é medido contra esse prazo, não contra a data gravada pelo sistema.
2. **Um pedido, uma tratativa**: linhas repetidas são unificadas, e o conflito de status fica registrado.
3. **Triagem**: atrasos já entregues ou ainda no prazo vão para comunicação em lote e não consomem capacidade.

### Prioridade

Toda tratativa leva o mesmo tempo. Com capacidade fixa, atender primeiro quem tem mais reais em jogo protege o máximo por dia.

```
prioridade   = (cancelamento + agravamento + recompra) × ajuste

cancelamento = P(cancelar | dias úteis de atraso) × valor em jogo
agravamento  = [P(ao fim do horizonte de espera) − P(hoje)] × valor em jogo
recompra     = P(recompra) × parcela perdida × ticket médio × (1 − CMV) ÷ exceções abertas do cliente
ajuste       = 1 + 10% se o cliente está sem produto utilizável − 10% se depende de terceiros

exposição    = cancelamento + recompra
reenvio      = valor × CMV + frete
```

As três parcelas já estão em reais, então o peso padrão é 1: usa o parâmetro de negócio como informado. Os dois ajustes de 10% são política operacional, não dado. A tela de Simulação mostra quantos pedidos do dia continuariam na lista sem eles, e todos os pesos podem ser alterados.

**Valor em jogo**: valor pago. Em pagamento pendente, só a margem. Em atraso já entregue, zero.

**Urgência**: crítica quando o atraso está em uma das duas faixas de maior risco *e* a exposição é ao menos o dobro da média.

**Parâmetros de negócio**: capacidade, custos, faixas de cancelamento e taxas de recompra são lidos do arquivo `parametros.md` carregado. Se algum não for encontrado, o sistema recusa o arquivo em vez de supor um valor.

### Comparação com o FIFO

Quatro políticas rodam sobre a mesma base, capacidade e medida de risco: FIFO atual, FIFO com a fila limpa, maior valor primeiro e GoOps. Assim é possível separar o ganho da limpeza do ganho da ordenação. São medidos a exposição coberta por dia e o risco adicional criado pela espera.

### Causas recorrentes

Para cada tipo de exceção, o sistema compara a participação do tipo dentro de um grupo (máquina, lote, rota, turno, marca e combinações) com a participação fora dele, escolhe o maior desvio, retira esses pedidos e repete. Um grupo só aparece com 12 casos ou mais, desvio padronizado de 6 ou mais e participação 2,5 vezes maior que a do restante. Nenhum nome de máquina, lote ou transportadora está escrito no código.

## Agente de IA

```mermaid
sequenceDiagram
  participant P as Pessoa
  participant N as Navegador (ferramentas e regras)
  participant S as /api/agent (guarda a chave)
  participant M as Modelo na Groq
  P->>N: Investigue o pedido
  loop até concluir
    N->>S: conversa com IDs trocados por apelidos
    S->>M: conversa + instruções + ferramentas
    M-->>N: chamada de ferramenta
    N->>N: executa e valida contra as regras
  end
  N-->>P: decisão, justificativa e plano registrado
```

- **Quinze ferramentas**, entre elas `investigar_pedido` (dossiê com sete consultas), `calcular_risco_cancelamento`, `recomendar_acao`, `registrar_plano_de_tratamento`, `analisar_padroes` e `exportar_fila_priorizada`.
- **O modelo decide, as regras limitam.** Uma decisão fora das ações permitidas para o tipo de exceção é recusada com o motivo, e o agente precisa corrigir. Exemplo: não há reembolso para pagamento pendente. A mensagem ao cliente também é conferida: sem o ID do pedido ou com termo interno, volta para ser reescrita.
- **Os números vêm das ferramentas**, nunca do modelo. Cada consulta pode ser aberta na tela com entrada e saída.
- **Nada é executado fora do sistema.** Os planos são simulações; reembolso, reenvio e nova produção pedem aprovação humana.
- **Sem modelo, o produto continua funcionando.** Sem chave, sem limite ou com o provedor fora do ar, um roteiro de regras usa as mesmas ferramentas, e a tela informa que não houve modelo de linguagem.

## Arquitetura

```
src/
  lib/engine/   motor analítico puro, sem dependência de interface
    calendar    dias úteis e feriados        finance     risco e custos
    parametros  leitura dos parâmetros       quality     qualidade dos dados
    dataset     validação dos CSVs           priority    fila e explicações
    prepare     prazo, deduplicação, triagem simulation  FIFO × priorizada
    causes      detecção de causas           actions     regras de recomendação
  lib/agent/    ferramentas, ciclo do agente, apelidos, roteiro sem modelo
  lib/demo/     gerador da base fictícia
  lib/ui/       estado, leitura de arquivos
  app/          telas e rotas de API
tests/          cálculos, validação, agente e detecção de causas
```

O motor roda no navegador, e o servidor existe só para proteger a chave do modelo. Isso dispensa banco de dados e evita que os arquivos carregados passem por um servidor. Os planos ficam no navegador: na demonstração, permanecem entre visitas; com dados carregados, somem ao fechar a aba.

**Stack**: Next.js, React, TypeScript, Tailwind CSS, Recharts, fflate e Vitest.

## Executar localmente

Requer Node.js 20.9 ou superior.

```bash
npm install
```

```bash
cp .env.example .env.local
```

```bash
npm run dev
```

Abra http://localhost:3000. Para conferir tipos, testes e build de uma vez, use `npm run check`.

### Configurar o modelo

1. Crie uma conta em [console.groq.com](https://console.groq.com) e gere uma chave em **API Keys**.
2. Cole a chave em `GROQ_API_KEY` no arquivo `.env.local`.
3. Reinicie o servidor. A tela do agente passa a mostrar "Modelo de linguagem ativo".

O modelo padrão é `openai/gpt-oss-120b`. Para usar outro da Groq com suporte a ferramentas, defina `GROQ_MODEL`.

### Usar os dados originais

- **Pela interface**: em *Carregar dados do case*, solte o ZIP, ou os três CSVs junto com o `parametros.md`.
- **Automaticamente, só em desenvolvimento**: coloque os arquivos em `./data` (ignorada pelo Git) e defina `GOOPS_DATA_DIR=./data`. Em produção essa rota sempre responde 404.

## Publicar na Vercel

1. Em [vercel.com/new](https://vercel.com/new), importe este repositório. O framework é detectado sozinho.
2. Em **Environment Variables**, adicione `GROQ_API_KEY`.
3. Clique em **Deploy** e confira na tela do agente se o modelo está ativo.

Se incluir a chave depois do primeiro deploy, faça um novo deploy para ela valer.

## O que foi testado

- **Cálculos e regras**: testes automatizados em `tests/`, executados com `npm test`.
- **Motor**: atraso, prazo, triagem e parcelas financeiras conferidos contra uma implementação independente em Python.
- **Interface**: fluxos principais em Chromium, em tela de computador e de celular.
- **Agente**: investigação, pergunta analítica e tratamento em sequência com o modelo real na Groq, sobre a base fictícia.

As respostas do modelo variam entre execuções. Por isso as regras são verificadas no código, e o plano passa por aprovação humana.

## Segurança e privacidade

- A chave fica só no servidor. A rota do agente fixa as instruções e as ferramentas, valida o formato, limita o tamanho e aplica um freio por IP.
- `.gitignore` e `.vercelignore` bloqueiam planilhas, compactados, PDF, arquivos de parâmetros, chaves e `.env`.
- O ID do pedido fica depois do `#` no endereço, parte que o navegador não envia ao servidor.
- Os dados carregados e os planos feitos sobre eles ficam só na aba aberta.
- IDs de pedido e cliente são trocados por apelidos antes de sair do navegador, e a cidade não é enviada, nem quando digitada na conversa com a grafia da base. Os demais dados do pedido investigado (produto, valor, UF, transportadora, histórico de compras) vão ao provedor do modelo.
- A resposta do modelo é exibida como texto, nunca como HTML.

## Premissas e limitações

- A base contém somente pedidos com exceção. As taxas são participações entre exceções, **não** taxas de falha da operação, e indicam onde investigar sem provar causa.
- Não há casos resolvidos nem data de resolução, então tempo de resolução e efetividade das tratativas não são calculados. A economia aparece apenas como cenário.
- A simulação não considera novas exceções e supõe que cada tratativa conclui o caso.
- Uma recompra vale um ticket médio, líquido do CMV. Compras seguintes são ignoradas.
- Para item faltante, o custo de reenvio é um teto: a base não informa qual item faltou.
- Os planos são locais a cada navegador. Uso por equipe exigiria banco de dados e autenticação.
- No plano gratuito da Groq, o limite de tokens por minuto causa pausas de alguns segundos entre pedidos. O agente espera e retoma; se a espera passar de 90 segundos, o roteiro de regras assume.
- O freio por IP vale por instância do servidor. Defina também um limite de uso na conta do provedor.
