# chain

PWA para acompanhar hábitos, instalável e disponível offline depois do primeiro acesso.

## Executar

Sirva esta pasta por um servidor HTTP local (service workers não funcionam em `file://`). Por exemplo:

```sh
npx serve .
```

Abra o endereço informado no navegador e entre com Google. Só a conta
`lucassdyas9@gmail.com`, com e-mail verificado, pode usar o app.
Os dados continuam sendo salvos no banco local; a sincronização com o Firestore
ainda não foi implementada.

## Modelo de dados

- **Hábito:** nome (obrigatório), ícone, intenção de implementação (opcional) e descrição (opcional), além de campos técnicos de identificação e criação.
- **Check-in:** conclusão diária separada do hábito, para que o registro de atividade não acrescente campos ao modelo do hábito.
- Toque no nome do hábito para abrir as ações: editar, pausar/retomar ou arquivar. Hábitos pausados ficam no final e não podem receber check-ins; hábitos arquivados podem ser restaurados.
- A exclusão de um hábito e de seus check-ins pede confirmação.
- Alterações locais aguardam a sincronização futura com Firebase. O login já está integrado.

## Firebase e acesso

O projeto `chain-90b8d` está configurado em `firebase-config.js`. Esse arquivo
contém a configuração pública do app web, sem credenciais de serviço.
O SDK de autenticação está empacotado em `vendor/firebase-auth.js` e incluído
no cache da PWA. Ao atualizar o SDK ou sua entrada em `scripts/`, execute:

```sh
npm ci
npm run build:firebase
```

O login usa Google e a persistência local padrão do Firebase Auth. O app só
exibe e permite alterar hábitos após confirmar uma sessão autorizada. Contas
diferentes são desconectadas. Sair esconde os dados e fecha formulários, sem
apagar os hábitos existentes neste navegador. Fazer um novo login requer rede.

No console Firebase, mantenha Google habilitado em Authentication e adicione
o domínio do site à lista de domínios autorizados. Para desenvolvimento,
inclua `localhost` se ele ainda não estiver na lista.

As regras de `firestore.rules` permitem acesso apenas a `users/{uid}/...`,
quando o UID corresponde ao usuário autenticado, o e-mail é exatamente
`lucassdyas9@gmail.com`, está verificado e o token foi emitido por login
`google.com`. Os demais caminhos permanecem bloqueados. A futura sincronização
deve usar `users/{uid}/habits/{habitId}` e `users/{uid}/checkIns/{checkInId}`.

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

## Pendências de sincronização

- Implementar `syncPendingChanges()` em `firebase-sync.js`, com reenvio idempotente e limpeza da fila somente após confirmação do servidor.
- Integrar o aviso `CHAIN_SYNC_PENDING` do service worker e sincronizar também na abertura do app e ao voltar a ficar online.
- Receber alterações da nuvem, resolver conflitos entre dispositivos e definir a validação dos campos de hábitos e check-ins nas regras.


# TODO
- organizar esses arquivos em dirs []
- tapa na ui e validar até ficar de uma forma que goste -> pedir ao chatgpt astra 6.3 para validar.
