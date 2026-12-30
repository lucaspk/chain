# Testes

Com Node.js 22 ou superior:

```sh
npm ci
npm test
```

Os testes usam o executor nativo do Node, o relógio controlado e um DOM mínimo
em `browser.mjs`. Os módulos reais `app.js` e `db.js` são carregados sem
reescrever seu código; o IndexedDB é fornecido por `fake-indexeddb`.
Cada teste recebe um banco isolado. Nos testes de interface comuns, o serviço
de sincronização é simulado; os testes específicos também exercitam os módulos
reais de sincronização.
`startup.test.mjs` verifica abertura local antes da confirmação da sessão,
check-ins com autenticação pendente, ausência de flash de login, rejeição de
sessão e manutenção da experiência local quando a verificação falha por rede.
`auth.test.mjs` também verifica a referência persistida de sessão, sua remoção
no logout e a proteção contra notificações atrasadas, sem duplicar tokens.

Para testar a interface em Chromium real, com viewport de celular:

```sh
npx playwright install chromium
npm run test:browser
```

A suíte em `tests/browser/` usa o app, IndexedDB e serviço de autenticação reais,
com SDK controlado e sincronização simulada. Confirma que CSS não faz o login
aparecer durante a restauração e que check-ins funcionam antes de o SDK carregar.
Para usar um Chrome já instalado, defina `CHAIN_CHROME_EXECUTABLE` com o caminho
do executável. Esses testes não equivalem à execução em um iPhone físico.

`pwa-icons.test.mjs` valida a declaração de ícone iOS e os tamanhos reais dos
PNGs do manifesto. `icons.spec.mjs` decodifica as imagens no navegador e verifica
opacidade e preservação dos elos dentro da área segura de recorte. O teste do
service worker também cobre a disponibilidade desses ícones sem rede.

`firebase-build.test.mjs` reconstrói o SDK em uma pasta temporária e compara
com o arquivo versionado, sem alterar o bundle usado pelo app. Rode `npm ci`
antes de gerar o bundle: o postinstall do Firebase pode alterar comentários
de licença das dependências, e o arquivo precisa corresponder à instalação
limpa usada pelo CI.

`auth.test.mjs` testa a configuração e o serviço de autenticação com um SDK
simulado. `auth-gate.test.mjs` testa a interface bloqueada sem sessão, a recusa
de outra conta, login e logout sem apagar os dados locais. Nos demais testes
de hábitos, a sessão simulada corresponde à conta autorizada.
As falhas de login também verificam mensagens específicas para domínio não
autorizado, pop-up bloqueado, provedor desabilitado, falta de conexão e erro
desconhecido, mantendo os hábitos bloqueados e o botão disponível para repetir.

Para testar as regras reais do Firestore no emulador, instale Java 25 ou
superior e execute:

```sh
npm run test:rules
```

A suíte em `tests/firebase/` valida as regras com tokens simulados. Testa
leitura, consultas, criação, edição e exclusão da conta permitida e nega
acesso sem sessão, com outro e-mail, e-mail não verificado, outro provedor,
outro UID ou fora do namespace permitido. Não usa credenciais de produção.

`sync.integration.test.mjs` usa o SDK real Firestore Lite e o emulador com as
regras publicáveis do projeto. Verifica os documentos por outro cliente,
recupera um cache local vazio, persiste desmarcações, simula perda de confirmação,
retoma a remoção de 475 check-ins após falha parcial e valida o fluxo completo
app → fila local → Firestore → novo cache. O projeto usado é sempre `demo-chain`.

`sync.test.mjs` verifica ordem, confirmação antes de remover itens da fila,
migração de dados antigos, recuperação e preservação de alterações feitas
durante o envio. `sync-controller.test.mjs` cobre falta de rede, retentativas,
foco, conexão, service worker e logout. `sync-ui.test.mjs` testa o indicador
de gravação local versus confirmação no Firestore e a tentativa manual.

O fuso é fixado em `America/Fortaleza` para verificar viradas de dia e a
diferença entre datas locais e UTC. A opção `--experimental-vm-modules`
permite carregar os módulos do navegador num contexto isolado e pode emitir
um aviso do Node.

A suíte cobre virada de dia, retorno ao app, cliques em telas desatualizadas,
envio duplicado, recuperação após falha de armazenamento, avisos de falta,
períodos de pausa e arquivo, dados antigos, check-ins, sequência, exclusão
e preservação dos dados na fila de sincronização.

`usability.test.mjs` cobre toques repetidos, atualização entre abas no mesmo
dia, cliques antes da atualização da tela, histórico com mais de 30 dias,
rascunhos abertos durante um salvamento anterior, erro de leitura após uma
gravação bem-sucedida e edição de um hábito excluído em outra aba.
O DOM mínimo simula os eventos de navegação e os atributos dos botões renderizados.

Siga `AGENTS.MD`: para cada problema, adicione um teste que o reproduza,
execute e confirme a falha antes de corrigir. Depois execute `npm test`.

Pausas e arquivos passam a registrar intervalos de inatividade. Um dia que
teve inatividade não gera aviso de falta; retomar exatamente à meia-noite
permite cobrar o dia que se inicia. Para hábitos antigos que continuam
inativos, o início do intervalo é desconhecido (`null`), evitando cobrar
um dia sem dados suficientes. Períodos antigos já encerrados não podem
ser reconstruídos.
