import { strict as assert } from 'node:assert';
import { mkdir, writeFile } from 'node:fs/promises';
import nodemailer from 'nodemailer';
import { customerMail } from '@/lib/customer-mail';

async function verify() {
  const transport = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
    disableUrlAccess: true,
    disableFileAccess: true,
  });
  await mkdir('test-results', { recursive: true });
  for (const locale of ['nl', 'de'] as const) {
    for (const kind of ['paid', 'sent'] as const) {
      const mail = await customerMail(
        kind,
        {
          locale,
          id: 'example',
          number: 'CBO-TEST-123',
          amount: 399,
          country: locale === 'de' ? 'DE' : 'NL',
          tracking: 'TEST<140>&3',
        },
        'https://office.example.test',
      );
      assert.equal(mail.attachments.length, 2);
      assert.match(mail.html, /cid:office-braini/);
      assert.match(mail.html, /href="https:\/\/office.example.test\/bestellingen\/example"/);
      assert.ok(mail.text.includes('Braini:') && mail.text.includes('CBO-TEST-123'));
      assert.equal(mail.text.includes('TEST<140>&3'), kind === 'sent');
      assert.equal(mail.html.includes('#beoordeling'), kind === 'sent');
      assert.equal(mail.html.includes('TEST&lt;140&gt;&amp;3'), kind === 'sent');
      assert.ok(!mail.html.includes('TEST<140>'));
      const output = await transport.sendMail({
        from: 'office@example.test',
        to: 'client@example.test',
        ...mail,
      });
      const raw = output.message.toString();
      assert.match(raw, /Content-ID: <office-braini>/i);
      assert.match(raw, /Content-Type: multipart\/alternative/i);
      let preview = mail.html;
      for (const img of mail.attachments)
        preview = preview.replace(
          `cid:${img.cid}`,
          `data:image/png;base64,${img.content.toString('base64')}`,
        );
      await writeFile(`test-results/${kind}-${locale}.html`, preview);
    }
  }
  transport.close();
  console.log(
    'OK: payment and shipping emails in Dutch and German, plaintext, HTML escaping and inline art. No SMTP send.',
  );
}
verify().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
