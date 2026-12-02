const $ = (id) => document.getElementById(id)

function show(kind, text) {
  const box = $('message')
  box.className = kind
  box.textContent = text
}

$('form').addEventListener('submit', async (event) => {
  event.preventDefault()
  $('submit').disabled = true
  $('result').style.display = 'none'
  show('', '')
  try {
    const res = await window.lisans.uret({
      machineId: $('machineId').value,
      customer: $('customer').value,
      major: $('major').value,
      passphrase: $('passphrase').value
    })
    $('passphrase').value = ''
    if (!res.ok) {
      show('error', res.message)
      return
    }
    $('text').value = res.text
    $('file').textContent = `Dosya: ${res.file}`
    $('result').style.display = 'block'
    show(
      'ok',
      `Lisans ${res.lisansNo} üretildi.` +
        (res.repeated ? ` Not: bu bilgisayar için daha önce ${res.repeated} üretilmişti.` : '') +
        ' lisans-kayit.json güncellendi; yedeğini güncelleyin.'
    )
  } catch {
    show('error', 'Lisans üretilemedi. Tekrar deneyin.')
  } finally {
    $('submit').disabled = false
  }
})

$('copy').addEventListener('click', async () => {
  const copied = await window.lisans.kopyala($('text').value)
  show(copied ? 'ok' : 'error', copied ? 'Lisans metni kopyalandı.' : 'Kopyalanamadı.')
})
