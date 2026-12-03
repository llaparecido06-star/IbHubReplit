# Atualização de comércio exterior da IA de Mercado

## Tratamento aplicado

- Foram adicionadas somente linhas de 2026 posteriores ao último mês já existente em cada base.
- Nenhuma linha de 2024–2025 foi substituída ou removida.
- `EXP_BRASIL` não foi alterada: o arquivo recebido não continha dados de 2026.
- Os dados anteriores a 2024 permanecem armazenados, mas as consultas da IA de Mercado nessas dez bases agora ficam limitadas a 2024 em diante. Pedidos explícitos anteriores ao corte são recusados sem consulta à base e sem consumo de crédito.
- Linhas com identificadores de declaração repetidos foram preservadas. Seis tabelas agora usam uma chave interna de linha; os identificadores originais continuam nos dados.
- O volume `CXS - 9L` do Panamá passou a aceitar valores decimais. As 1.076 linhas fracionárias do recorte carregado foram mantidas.

## Linhas adicionadas

| Base | Meses adicionados de 2026 | Linhas |
| --- | --- | ---: |
| Importação — Peru | julho–agosto | 2.070 |
| Importação — República Dominicana | junho–julho | 2.642 |
| Importação — México | julho–setembro | 6.461 |
| Importação — Panamá | julho–setembro | 1.178 |
| Exportação — Chile | junho–agosto | 34.577 |
| Exportação — Uruguai | agosto–outubro | 215 |
| Exportação — Argentina | julho–setembro | 21.093 |
| Importação — Equador | julho–outubro | 3.273 |
| Importação — Colômbia | junho–agosto | 998 |
| **Total** |  | **72.507** |

## Verificações

- A carga foi executada em uma única transação; todas as nove cópias foram confirmadas.
- A contagem persistida por base e mês coincide com os recortes dos arquivos recebidos.
- Os IDs internos ficaram únicos em todas as tabelas alteradas.
- Os RPCs de consulta filtrada retornaram resultados nas nove bases atualizadas.
- O período acessível foi alterado apenas na camada da IA; os registros históricos não foram excluídos.
