import { isEmpty } from 'lodash'
import { action } from 'mobx'
import { observer } from 'mobx-react'
import { Component } from 'react'

import { ContactsCreateForm } from '#/components/ContactCreateForm'
import type { ContactInfo, Phonebook } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'

@observer
export class PagePhonebookUpdate extends Component<{
  contact: Phonebook
}> {
  render() {
    return (
      <ContactsCreateForm
        onBack={ctx.nav.backToPageContactPhonebook}
        onSave={(p: ContactInfo, hasUnsavedChanges: boolean) =>
          this.save(p, hasUnsavedChanges)
        }
        title={intl`Update phonebook`}
        updatingPhonebook={this.props.contact}
      />
    )
  }

  @action save = (p: ContactInfo, hasUnsavedChanges: boolean) => {
    if (!hasUnsavedChanges) {
      ctx.nav.goToPageContactPhonebook()
      return
    }
    if (isEmpty(p)) {
      return
    }
    // board contacts-pb-save-failed: the page stays with what was typed, a toast says so
    if (!ctx.pbx.client || ctx.auth.pbxState !== 'success') {
      ctx.contact.pbSaveFailed(new Error('PBX not connected'))
      return
    }
    // p is the open form's own object: a failed save must leave it whole
    const { phonebook, ...info } = p

    const contactUpdate = {
      id: this.props.contact.id,
      display_name: ctx.contact.getManagerContact(p.$lang)?.toDisplayName(info),
      phonebook,
      shared: !!this.props.contact?.shared,
      info,
    } as Phonebook
    ctx.pbx
      .setContact(contactUpdate)
      .then(() => this.onSaveSuccess(contactUpdate))
      .catch(ctx.contact.pbSaveFailed)
  }
  onSaveSuccess = (phonebook: Phonebook) => {
    ctx.nav.goToPageContactPhonebook()
    ctx.contact.upsertPhonebook(phonebook)
  }
}
