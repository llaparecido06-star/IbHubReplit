# Retail — inventário da qualidade da fonte

**Leitura em 19/10/2026 às 16h09 BRT (19h09 UTC).**

## Escopo e garantias

Inventário completo dos **31.696 registros** de `public.market_brasil_retail`,
no Supabase externo usado pela aplicação. Identidade do destino conferida com a
configuração Supabase do aplicativo, TLS verificado e transação
`REPEATABLE READ READ ONLY`, com verificação de `transaction_read_only=on`.
Nenhum registro, saldo, histórico, plano ou política de cobrança foi alterado.
Não foram executadas pesquisas pagas, nem consultados dados pessoais.

As categorias abaixo **se sobrepõem**: um EAN pode ter marca, embalagem e descrição
divergentes ao mesmo tempo. Contagens de alertas não devem ser somadas como produtos.

## Resultado

| Indicador | Quantidade | Interpretação |
|---|---:|---|
| Registros lidos | 31.696 | Censo, não amostra |
| SCANTECH | 25.648 | Uma das fontes da tabela |
| VAREJO | 6.048 | Outra fonte da mesma tabela |
| EANs estruturais de 8–13 dígitos | 26.784 | Não equivale à validação GS1 de cada código |
| Grupos de código repetido, incluindo 14 dígitos | 4.383 | 8.952 registros envolvidos |
| Grupos de identidade repetida compatível | 215 | Todos da fonte VAREJO; período não comprovado |
| Grupos de 8–13 dígitos com divergências cadastrais ou de descrição | 4.161 | Não prova que sejam 4.161 produtos diferentes |
| Grupos com alguma divergência cadastral | 4.119 | 4.114 entre SCANTECH e VAREJO; 5 internos ao VAREJO |
| EANs com marca divergente | 1.840 | Todos entre as duas fontes; inclui abreviações e marcas genéricas |
| EANs com embalagem divergente | 120 | Inclui caixa versus garrafa |
| EANs com país divergente | 228 | Exige validação; não escolher uma fonte automaticamente |
| EANs com descrição divergente | 3.879 | 42 sem outra divergência cadastral |
| Registros sem descrição utilizável | 1.385 | 4,37% da tabela, todos da SCANTECH |
| EANs sem descrição em nenhuma observação | 1.098 | Não há nome recuperável dentro do próprio EAN |
| Linhas sem descrição recuperáveis por identidade compatível | 10 | Reuso em memória somente; nada preenchido no banco |
| Registros fora do contrato atual de 8–13 dígitos | 350 | Todos têm 14 dígitos e dígito verificador consistente |
| Pares idênticos em todas as colunas, exceto ID | 3 | Três linhas excedentes; suspeita de duplicação, sem exclusão |

O validador conservador atual sinaliza **9.934 registros (31,34%)** envolvidos em
ausência de identificação, divergência ou código fora de seu contrato. Isso **não
significa 31,34% de dados comprovadamente errados**. Também não significa que toda
consulta Retail falhará: depende dos EANs candidatos selecionados.

## Causas observadas, não apenas hipóteses de teste

### 1. Colunas de mesmo nome não têm necessariamente o mesmo significado

Na SCANTECH, `NAC / IMP` contém “Importado” ou “Nacional”. No VAREJO,
também contém “EUROPA”, “AMERICA DO SUL”, “OCEANIA” e outros continentes.
Isso explica parte dos **4.038 EANs com valores divergentes nessa coluna**.
São classificações diferentes misturadas, não prova automática de produtos distintos.

`TIPO` também mistura “VINHO TINTO”, “TINTO”, “TINTO SECO” e, no VAREJO,
“UNIDADE”, “PACK 06 UNIDADES”, “PACK 12 UNIDADES”. Há **4.080 EANs**
com divergência nesse campo. Cor, estilo e unidade comercial precisam ser separados.

### 2. Fabricante nem sempre representa o mesmo papel comercial

Há **3.900 EANs com fabricante divergente**. Em observações compartilhadas,
uma fonte registra vinícola e a outra registra uma empresa de distribuição/importação
ou um nome comercial ampliado. Não é seguro tratar tudo como sinônimo de fabricante.

### 3. Caixa e garrafa podem compartilhar a referência

EAN `8008863004014`: embalagem “4500” com descrição “6X750ML” na SCANTECH,
contra embalagem “750” e descrição de garrafa no VAREJO. A divergência é real
no cadastro, mas pode refletir unidade comercial, não vinho diferente.
Não dividir ou multiplicar preços/quantidades automaticamente.

### 4. Há contradições que precisam de validação de origem

EAN `715126000116`: país “ESTADOS UNIDOS” em uma observação e “CHILE”
em outra. Não é mera pontuação ou caixa alta. O inventário não determina qual
fonte está correta.

EAN `7794450005489`: marcas “NICOLA CATENA” e “CATENA ZAPATA”, acompanhadas
de descrições distintas. Pode haver nível de marca diferente ou associação incorreta;
o código sozinho não resolve a identidade.

### 5. Códigos de 14 dígitos não devem ser chamados de inválidos automaticamente

Os **350 registros** recusados pelo contrato estrutural atual têm 14 dígitos e
passam no cálculo do dígito verificador GTIN. São candidatos a GTIN-14 de embalagem.
O cálculo não certifica cadastro GS1, propriedade do código nem equivalência
com uma garrafa. O contrato atual precisa distinguir “não suportado” de “inválido”.
Não remover o primeiro dígito para forçar um EAN-13.

## Snapshots e repetição

Os 215 grupos repetidos compatíveis passam na comparação de identidade, mas
**não estão certificados como snapshots mensais independentes**.
A tabela tem `FONTE`, porém não tem coluna explícita de mês de observação,
data de coleta, lote de importação ou janela de cobertura. `IMP 24 MESES`
não é uma identificação de mês.

Os três pares totalmente idênticos merecem revisão de carga, mas sem
proveniência não é possível concluir que uma das linhas deva ser apagada.
A base mãe consolidada de 24 meses não deve ser somada às bases mensais
como se fossem períodos sem sobreposição.

## Prioridades propostas — ainda não executadas

1. **Definir um contrato por fonte**, preservando os valores originais:
   nacional/importado separado de continente; fabricante separado de importador;
   cor/estilo separados de unidade comercial. Validar com o responsável pelos dados.
2. **Distinguir GTIN-14 de código inválido** e caixa de garrafa, antes de permitir
   consolidação ou comparação de preço por unidade.
3. **Revisar os 228 EANs com país e os 120 com embalagem divergentes**, além dos
   5 grupos com divergência cadastral interna ao VAREJO. Os conjuntos se sobrepõem.
4. **Tratar descrições ausentes sem inventar nomes**: os 1.098 EANs inteiramente
   sem descrição precisam de informação autorizada da fonte. Os 10 casos recuperáveis
   já podem ser apresentados apenas com descrição efetivamente existente e compatível,
   sem alteração da tabela.
5. **Adicionar proveniência às futuras cargas**: fonte, período de cobertura,
   mês de observação, unidade comercial e identificador de lote. Não reconstruir
   retrospectivamente datas que a fonte não fornece.

Enquanto não houver validação, manter recusa explícita de consolidação ambígua.
O inventário demonstra que a recusa conservadora pode ser ampla; não autoriza
afrouxar o controle com aliases automáticos ou escolher a primeira observação.

## Anexo técnico

CSV separado com EAN/GTIN, IDs de origem, campos e valores divergentes,
descrições e fontes; inclui grupos compatíveis para revisão de snapshots.
Os IDs são exclusivamente de linhas Retail, não de usuários.
Os alertas repetidos por EAN são intencionais: representam motivos diferentes.
Nenhuma credencial ou informação pessoal foi exportada.
