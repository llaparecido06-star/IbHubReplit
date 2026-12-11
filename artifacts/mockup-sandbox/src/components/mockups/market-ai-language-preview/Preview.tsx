import "./_group.css";

export function Preview() {
  return (
    <main className="market-ai-language-preview">
      <div className="market-ai-preview-note">
        <span className="market-ai-preview-dot" aria-hidden="true" />
        Prévia com dados fictícios — nada foi consultado ou enviado
      </div>

      <section className="market-ai-chat" aria-label="Prévia da conversa com IA de Mercado">
        <header className="market-ai-chat-header">
          <div>
            <div className="market-ai-chat-heading">Brasil · Importação</div>
            <div className="market-ai-chat-subheading">Resposta da base + leitura dos dados</div>
          </div>
          <div className="market-ai-chat-actions">
            <span className="market-ai-credit">⚡ 147</span>
            <button className="market-ai-new-query" type="button">Nova consulta</button>
          </div>
        </header>

        <div className="market-ai-conversation">
          <div className="market-ai-user-row">
            <div className="market-ai-user-bubble">
              Quais países lideraram as importações brasileiras de vinho em 2026?
            </div>
          </div>

          <div className="market-ai-assistant-row">
            <div className="market-ai-assistant-avatar" aria-hidden="true">✦</div>
            <div>
              <article className="market-ai-assistant-bubble">
                <p className="market-ai-answer">
                  Importações brasileiras de vinho por país de origem,
                  participação no valor FOB, 2026:
                </p>
                <ol className="market-ai-answer-list">
                  <li><strong>1. Chile</strong> — 34,2%</li>
                  <li><strong>2. Argentina</strong> — 27,6%</li>
                  <li><strong>3. Portugal</strong> — 14,8%</li>
                </ol>

                <section className="market-ai-analysis" aria-label="Leitura dos dados">
                  <div className="market-ai-analysis-label">
                    <span className="market-ai-analysis-icon" aria-hidden="true">↗</span>
                    Leitura dos dados
                  </div>
                  <p className="market-ai-analysis-text">
                    O Chile lidera, com 34,2% do valor FOB — 6,6 pontos
                    percentuais acima da Argentina. Portugal aparece em
                    terceiro, 12,8 pontos abaixo do segundo colocado.
                  </p>
                  <p className="market-ai-analysis-footnote">
                    Interpretação baseada somente nos números exibidos acima.
                  </p>
                </section>
              </article>
              <div className="market-ai-feedback" aria-label="Avaliação da resposta">
                <span aria-hidden="true">👍</span>
                <span aria-hidden="true">👎</span>
              </div>
            </div>
          </div>
        </div>

        <footer className="market-ai-composer">
          <div className="market-ai-input">
            <span className="market-ai-input-placeholder">
              Pergunte sobre market share, preços médios, rankings...
            </span>
          </div>
          <button className="market-ai-send" type="button" disabled>Enviar</button>
        </footer>
      </section>
    </main>
  );
}
