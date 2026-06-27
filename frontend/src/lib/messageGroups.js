const minuteFormatter = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function groupMessagesByMinute(messages) {
  return messages.reduce((groups, message) => {
    const normalizedMessage = withMessageTimestamp(message);
    const minuteKey = getMessageMinuteKey(normalizedMessage.createdAt);
    const previousGroup = groups.at(-1);

    if (
      previousGroup?.role === normalizedMessage.role &&
      previousGroup.minuteKey === minuteKey
    ) {
      previousGroup.messages.push(normalizedMessage);
      return groups;
    }

    groups.push({
      id: `${normalizedMessage.role}-${minuteKey}-${normalizedMessage.id}`,
      role: normalizedMessage.role,
      createdAt: normalizedMessage.createdAt,
      minuteKey,
      displayTime: formatMessageMinute(normalizedMessage.createdAt),
      messages: [normalizedMessage],
    });

    return groups;
  }, []);
}

export function formatMessageMinute(createdAt) {
  return minuteFormatter.format(new Date(createdAt));
}

function withMessageTimestamp(message) {
  return {
    ...message,
    createdAt: message.createdAt || new Date().toISOString(),
  };
}

function getMessageMinuteKey(createdAt) {
  const date = new Date(createdAt);
  const parts = Object.fromEntries(
    minuteFormatter.formatToParts(date).map((part) => [part.type, part.value]),
  );

  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
