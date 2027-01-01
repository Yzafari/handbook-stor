# Notification Click Verification Checklist (Mobile)

1. Sign in on a real device with a user that has unread notifications.
2. Record the unread badge count on the app icon/header.
3. Open the notifications screen and confirm unread items have the unread style.
4. Tap one unread notification.
5. Confirm the item becomes read immediately.
6. Confirm the unread badge count decreases by 1.
7. Confirm navigation opens the expected target screen.
8. For PUBLIC_CHAT: confirm chat opens and scrolls to the highlighted message.
9. For PRIVATE_CHAT: confirm project chat opens and scrolls to the highlighted message.
10. For TICKET and MARKET_ORDER: confirm the related detail screen opens.
11. For SAFETY_VIDEO, PAYMENT, and AD_REQUEST: confirm the expected screen opens.
12. For TARGETED_ALERT, ADMIN_BROADCAST, and GENERAL: confirm fallback navigation works.
13. For old notifications without targetType: confirm inferred navigation still works.
14. Tap an already-read notification and confirm no badge change but navigation still works.
15. If the target message is older than initially loaded chat messages, confirm older messages load until the target appears and is highlighted.
16. Background and reopen the app, then confirm badge and read state refresh correctly.
17. Compare the badge count with web after reading a notification.
PY