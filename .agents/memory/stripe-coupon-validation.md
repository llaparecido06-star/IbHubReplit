---
name: Validação de restrições de cupons Stripe
description: Campos expansíveis e limites de edição ao conferir ofertas no Stripe.
---

Não copie cegamente `first_time_transaction` ao criar códigos derivados da oferta.
A condição comercial é nova assinatura, não cliente que nunca comprou.

Links de representantes devem preencher visivelmente o código correspondente
e enviá-lo automaticamente ao checkout, não só guardar atribuição invisível.
Ao trocar de representante, um código salvo para outro link não deve prevalecer.

**Why:** o usuário pediu que o cliente veja o código próprio do representante,
sem digitação, em vez da oferta geral.

**How to apply:** preserve o código na passagem pelo login e aplique o
`promotion_code` validado no servidor. Teste também a troca de links no mesmo
navegador, mantendo a prioridade de uma edição manual explícita no mesmo link.

**Why:** a promoção geral tinha essa restrição, mas a aplicação usa o cupom
diretamente após validar assinaturas. Copiar a flag para códigos efetivamente
aplicados como promotion code restringiria o público sem autorização.

**How to apply:** valide o cupom e os produtos, preserve a promoção geral e
confirme que os novos códigos respeitam as regras comerciais em vez de
herdarem limitações acidentais do código de referência.

Ao verificar a elegibilidade de produtos de um cupom Stripe, solicite explicitamente a expansão de `applies_to`. A ausência desse campo numa resposta não comprova que o cupom seja irrestrito.

**Why:** Uma consulta sem expansão omitiu a restrição existente aos cinco produtos mensais e levou a um diagnóstico incorreto de oferta irrestrita. A consulta expandida confirmou a configuração.

**How to apply:** Valide a lista expandida contra os produtos dos preços elegíveis antes de informar divergências ou decidir aplicar um desconto. Não interprete campo omitido como permissão ampla.

Expandir `promotion.coupon` não expande automaticamente `coupon.applies_to`. Mesmo quando o cupom já veio como objeto, consulte-o com a expansão de `applies_to` antes de validar ou anunciar ausência de restrições.

**Why:** A expansão do objeto relacionado ainda pode omitir o campo de elegibilidade, produzindo o mesmo falso alerta de cupom irrestrito.

Prazo de resgate e produtos elegíveis não são editáveis pela atualização de cupons. Quando precisar substituí-los, preserve as condições comerciais autorizadas e mantenha somente um código promocional ativo com o nome anunciado.

**Why:** A substituição exige desativar o código anterior antes de reutilizar o mesmo nome; uma falha intermediária pode deixar a oferta indisponível.

**How to apply:** Prepare e valide o novo cupom antes da troca, use idempotência, tenha recuperação do código anterior e confira o estado final no provedor. Ao reutilizar restrições da resposta, envie apenas campos de criação válidos e valores não nulos.

Ao importar configurações do Checkout Studio, preserve as regras comerciais e os vínculos necessários à liberação automática, mesmo quando o arquivo genérico ordenar a remoção de parâmetros não listados.

**Why:** O usuário autorizou adaptar o arquivo preservando as regras atuais, em vez de aplicá-lo literalmente. Remover a identificação e o desconto validado quebraria a contratação existente.

**How to apply:** Não remover metadata de usuário/plano/pacote, identificação do cliente ou proteções existentes. Desconto automático e entrada de código promocional são alternativas incompatíveis na mesma sessão. Ativar aceite obrigatório dos termos somente após confirmar a URL legal na conta Stripe que efetivamente cria o checkout.
