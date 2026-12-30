# chain

PWA para acompanhar hábitos, instalável e disponível offline depois do primeiro acesso.

## Executar

Sirva esta pasta por um servidor HTTP local (service workers não funcionam em `file://`). Por exemplo:

```sh
npx serve .
```

Abra o endereço informado no navegador e entre com Google. Só a conta
`lucassdyas9@gmail.com`, com e-mail verificado, pode usar o app.
Os dados são salvos imediatamente no banco local e enviados em background
ao Firestore. O indicador na tela distingue dados locais de dados confirmados
na nuvem.

## Modelo de dados

- **Hábito:** nome (obrigatório), ícone, intenção de implementação (opcional) e descrição (opcional), além de campos técnicos de identificação e criação.
- **Check-in:** conclusão diária separada do hábito, para que o registro de atividade não acrescente campos ao modelo do hábito.
- Toque no nome do hábito para abrir as ações: editar, pausar/retomar ou arquivar. Hábitos pausados ficam no final e não podem receber check-ins; hábitos arquivados podem ser restaurados.
- A exclusão de um hábito e de seus check-ins pede confirmação.
- Alterações locais entram em uma fila persistente e são enviadas ao Firestore após o login.

## Ícone de instalação

O símbolo de dois elos usa `icon.svg` como fonte. O iPhone recebe
`apple-touch-icon.png` (180 px); o manifesto oferece PNGs de 192 e 512 px,
com fundo opaco e símbolo dentro da área segura para recortes adaptáveis.
Todos esses arquivos fazem parte do cache offline da PWA.

Após editar o SVG, gere novamente os PNGs e versione os resultados:

```sh
npx playwright install chromium
npm run build:icons
```

## Firebase e acesso

O projeto `chain-90b8d` está configurado em `firebase-config.js`. Esse arquivo
contém a configuração pública do app web, sem credenciais de serviço.
O SDK de autenticação e Firestore Lite está empacotado em
`vendor/firebase-auth.js` e incluído no cache da PWA. Ao atualizar o SDK ou
sua entrada em `scripts/`, execute:

```sh
npm ci
npm run build:firebase
```

O login usa Google e a persistência local padrão do Firebase Auth. No primeiro
acesso, o app aguarda confirmar uma sessão autorizada. Em reaberturas, uma
referência local da última sessão permitida abre os hábitos e aceita alterações
locais enquanto o Firebase restaura a sessão em segundo plano. Essa referência
contém apenas versão, UID e e-mail; não contém tokens nem autoriza o Firestore.
O envio começa somente após a confirmação da sessão real. Sem conexão, os
dados e a fila locais continuam disponíveis; uma sessão ausente ou recusada
esconde os dados e mostra o login. Contas diferentes são desconectadas.
Sair remove a referência imediatamente, esconde os dados e fecha formulários,
sem apagar os hábitos existentes. Fazer um novo login requer rede.

O shell e a fonte Figtree são servidos localmente e ficam no cache da PWA,
sem folha de estilo externa bloqueando a abertura. A licença da fonte está em
`fonts/OFL.txt`. O botão de login fica oculto até terminar a restauração,
evitando que ele apareça antes da tela inicial de uma sessão existente.

No console Firebase, mantenha Google habilitado em Authentication e adicione
`lucaspk.github.io` em **Authentication → Configurações → Domínios autorizados**
para permitir o login em `https://lucaspk.github.io/chain/`. Cadastre somente
o hostname, sem `https://` nem `/chain/`. Publicar regras do Firestore não
configura essa lista. Para desenvolvimento, inclua `localhost` se ele ainda
não estiver na lista. Autorizar o domínio mantém a restrição à conta permitida.

O app distingue domínio não autorizado, pop-up bloqueado, login cancelado,
provedor desabilitado e falha de conexão. Para outras falhas, exibe o código
`auth/...` junto da mensagem para facilitar o diagnóstico. Se o navegador
bloquear a janela do Google, permita pop-ups para o site e tente novamente.

As regras de `firestore.rules` permitem acesso apenas a `users/{uid}/...`,
quando o UID corresponde ao usuário autenticado, o e-mail é exatamente
`lucassdyas9@gmail.com`, está verificado e o token foi emitido por login
`google.com`. Os demais caminhos permanecem bloqueados. A sincronização usa
`users/{uid}/habits/{habitId}` e `users/{uid}/checkIns/{habitId}_{YYYY-MM-DD}`.

Para validar e publicar as regras:

```sh
npm run test:rules
npx firebase login
npx firebase deploy --only firestore:rules --project chain-90b8d
```

Os testes usam exclusivamente o emulador com o projeto fictício `demo-chain`.
Commit e push não publicam as regras do Firestore. Alternativamente, copie
`firestore.rules` para Firestore Database → Rules no console e publique.

As regras protegem o banco; não impedem a criação de uma identidade no Firebase
Authentication. Para impedir a própria autenticação no servidor antes da
emissão do token, é necessário habilitar Identity Platform e configurar
funções de bloqueio (`beforeCreate`/`beforeSignIn`). Essas funções não estão
implementadas neste projeto. A interface recusa outras contas e o Firestore
nega acesso a elas quando estas regras estão publicadas.

## Sincronização e persistência

Cada hábito é um documento. Cada check-in diário é outro documento, com
`habitId`, `date` (dia local), `completed`, `createdAt` e `updatedAt`
(timestamp do servidor). Marcar grava `completed: true`; desmarcar grava
`completed: false` no mesmo ID. Reenviar a operação não duplica documentos.

As ações primeiro atualizam o IndexedDB e a fila local na mesma transação.
A fila é processada em ordem e cada operação só sai após o Firestore confirmar
a gravação. Falhas mantêm a operação pendente, com novas tentativas automáticas
de 2 até 60 segundos enquanto o app está ativo. Os registros locais anteriores
à integração também são incluídos no primeiro envio, se necessário.

O envio começa após cada alteração. Ao entrar, voltar à tela ou recuperar
a conexão, o app envia pendências e recupera os hábitos e conclusões da nuvem.
As alterações feitas durante essa leitura permanecem na fila e são preservadas.
Um dispositivo com cache vazio consegue recuperar os dados do Firestore.
O uso previsto é de um dispositivo ativo por vez.

A interface só informa **Tudo salvo no Firestore** após a confirmação do
servidor e a verificação de que a fila está vazia. Quando offline ou diante
de erro, informa que os dados permanecem no dispositivo e oferece nova
tentativa. O funcionamento não depende da API Background Sync: os gatilhos
de abertura, foco, conexão e tentativa manual também fazem o envio.
Se o iPhone suspender ou fechar o app antes de terminar, a fila fica no
IndexedDB e é retomada quando o app voltar a executar com uma sessão válida.

Uma alteração normal envia apenas as operações pendentes, sem baixar todo
o histórico novamente. As leituras de recuperação buscam os hábitos e os
check-ins com `completed: true`. O cache local mantém esses registros para
calcular a sequência completa, inclusive quando ela ultrapassa a corrente
visível na tela.

Excluir um hábito remove seus check-ins em lotes de até 400 documentos.
Um marcador temporário impede que uma exclusão interrompida reapareça como
hábito ativo; a fila só confirma a operação depois da limpeza completa.

### Verificar no iPhone

1. Entre, crie um hábito e marque sua conclusão.
2. Aguarde **Tudo salvo no Firestore** e confira os documentos em
   `users/{uid}/habits` e `users/{uid}/checkIns` no console Firebase.
3. Desconecte a rede, altere um hábito e confira a indicação de gravação local.
4. Restaure a rede ou volte ao app; ele deve enviar a fila e confirmar o envio.
5. Feche e reabra a PWA: os hábitos locais devem aparecer sem passar pelo login.
   Repita offline e confirme que os check-ins entram na fila. Ao sair, reabrir
   deve mostrar o login e manter os hábitos ocultos.

Os testes automatizados fazem esse fluxo com o SDK real no emulador, incluindo
leitura independente e recuperação em um banco local vazio. Não usam sua
sessão Google nem gravam dados de teste no projeto de produção.

Validação detalhada dos campos nas regras e edição concorrente de vários
dispositivos não fazem parte desta implementação.


# TODO
- organizar esses arquivos em dirs []
- tapa na ui e validar até ficar de uma forma que goste -> pedir ao chatgpt astra 6.3 para validar.
